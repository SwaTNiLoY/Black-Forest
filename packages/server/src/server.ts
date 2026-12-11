import { createServer, type Server as HttpServer } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import cors from 'cors';
import express from 'express';
import { Server as IOServer, type Socket } from 'socket.io';
import { Room, RoomError, cleanName, type RoomOptions } from './room';
import { RoomManager } from './roomManager';
import { FileStore, MemoryStore } from './store';

export interface ServerOptions {
  clientOrigin?: string | string[] | true;
  publicUrl?: string;
  botDelayMs?: number;
  reconnectWindowMs?: number;
  minTurnTimerSec?: number;
  roomTtlMs?: number;
  dataDir?: string;
  staticDir?: string;
}

interface Ctx { room: Room; memberId: string }
type Ack = (r: unknown) => void;

export function createGameServer(o: ServerOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: o.clientOrigin ?? true }));
  const httpServer: HttpServer = createServer(app);
  const io = new IOServer(httpServer, { cors: { origin: o.clientOrigin ?? true }, maxHttpBufferSize: 20_000, pingInterval: 10_000, pingTimeout: 8_000 });
  const opts: RoomOptions = {
    botDelayMs: o.botDelayMs ?? 1400, reconnectWindowMs: o.reconnectWindowMs ?? 90_000, minTurnTimerSec: o.minTurnTimerSec ?? 15,
  };
  const store = o.dataDir ? new FileStore(o.dataDir) : new MemoryStore();
  const rooms = new RoomManager({
    emit: (sid, ev, payload) => { io.to(sid).emit(ev, payload); },
    kick: (sid) => { const s = io.sockets.sockets.get(sid); if (s) { s.emit('kicked', { reason: 'Signed in elsewhere' }); s.data.ctx = undefined; } },
    now: Date.now, opts,
  }, store, o.roomTtlMs ?? 6 * 3600_000);
  const publicUrl = o.publicUrl ?? 'http://localhost:5173';

  // ---------------------------------------------------------------- HTTP
  app.get('/health', (_q, res) => res.json({ ok: true, rooms: rooms.rooms.size }));
  app.get('/api/public-rooms', (_q, res) => res.json(rooms.publicRooms()));
  app.get('/api/rooms/:code', (req, res) => {
    const r = rooms.get(req.params.code);
    if (!r) return res.status(404).json({ error: 'Room not found' });
    res.json({ code: r.code, players: r.members.length, maxPlayers: r.settings.maxPlayers, started: !!r.game, inviteUrl: `${publicUrl}/?room=${r.code}` });
  });
  if (o.staticDir && existsSync(o.staticDir)) {
    app.use(express.static(o.staticDir));
    app.get('*', (_q, res) => res.sendFile(resolve(o.staticDir!, 'index.html')));
  }

  // ---------------------------------------------------------------- sockets
  io.on('connection', (socket: Socket) => {
    // crude per-socket rate limit: 40 messages / 5 s
    const stamps: number[] = [];
    const limited = () => { const t = Date.now(); while (stamps.length && t - stamps[0]! > 5000) stamps.shift(); stamps.push(t); return stamps.length > 40; };
    const ctx = (): Ctx => (socket.data.ctx as Ctx | undefined) ?? fail('Join a room first');
    const fail = (m: string): never => { throw new RoomError(m); };

    const on = (event: string, fn: (data: any) => object | void) => {
      socket.on(event, (data: unknown, ack?: Ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          if (limited()) return reply({ ok: false, error: 'Slow down' });
          if (data != null && typeof data !== 'object') return reply({ ok: false, error: 'Bad request' });
          reply({ ok: true, ...(fn((data ?? {}) as any) ?? {}) });
        } catch (e) {
          if (e instanceof RoomError) reply({ ok: false, error: e.message });
          else { console.error(`[socket ${event}]`, e); reply({ ok: false, error: 'Server error' }); }
        }
      });
    };
    const attach = (room: Room, memberId: string) => { socket.data.ctx = { room, memberId } satisfies Ctx; room.connect(memberId, socket.id); };
    const session = (room: Room, m: { id: string; token: string }) => ({ code: room.code, playerId: m.id, token: m.token, inviteUrl: `${publicUrl}/?room=${room.code}` });

    on('room:create', (d) => {
      const name = cleanName(d.name);
      const room = rooms.create();
      try {
        const m = room.addHuman(name);
        if (d.settings !== undefined) room.updateSettings(m.id, d.settings);
        attach(room, m.id);
        return session(room, m);
      } catch (e) { rooms.remove(room.code); throw e; }
    });
    on('room:join', (d) => {
      const room = rooms.get(d.code) ?? fail('Room not found');
      const m = room.addHuman(cleanName(d.name));
      attach(room, m.id);
      return session(room, m);
    });
    on('room:rejoin', (d) => {
      const room = rooms.get(d.code) ?? fail('Room not found');
      if (typeof d.playerId !== 'string' || typeof d.token !== 'string') fail('Invalid session');
      const m = room.authenticate(d.playerId, d.token);
      attach(room, m.id);
      return session(room, m);
    });
    on('room:ready', (d) => { const c = ctx(); c.room.setReady(c.memberId, !!d.ready); });
    on('room:settings', (d) => { const c = ctx(); c.room.updateSettings(c.memberId, d.settings); });
    on('room:addBot', () => { const c = ctx(); c.room.addBot(c.memberId); });
    on('room:remove', (d) => { const c = ctx(); if (typeof d.playerId !== 'string') fail('Bad request'); c.room.remove(c.memberId, d.playerId); });
    on('room:start', () => { const c = ctx(); c.room.start(c.memberId); });
    on('room:rematch', () => { const c = ctx(); c.room.rematch(c.memberId); });
    on('room:leave', () => {
      const c = ctx(); socket.data.ctx = undefined; c.room.leave(c.memberId);
      if (!c.room.members.some((m) => !m.isBot && (m.token || !c.room.game))) rooms.remove(c.room.code);
    });
    on('game:action', (d) => {
      const c = ctx();
      if (typeof d.action !== 'object' || d.action === null) fail('Malformed action');
      c.room.dispatch(c.memberId, d.id, d.action);
    });
    on('chat:send', (d) => { const c = ctx(); c.room.chat(c.memberId, d.text); });
    on('ping:time', () => ({ serverTime: Date.now() }));

    socket.on('disconnect', () => {
      const c = socket.data.ctx as Ctx | undefined;
      if (c) c.room.disconnect(socket.id);
    });
  });

  rooms.startSweeper();
  return {
    app, httpServer, io, rooms,
    listen: (port: number) => new Promise<number>((res) => httpServer.listen(port, () => res((httpServer.address() as { port: number }).port))),
    close: () => new Promise<void>((res) => {
      rooms.closeAll(); if (store instanceof FileStore) store.flushAll();
      io.close(() => res());
    }),
  };
}
