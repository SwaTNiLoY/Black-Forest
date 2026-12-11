import { io, type Socket } from 'socket.io-client';
import type { GameEnvelope, LobbyView, LogEntry } from '../src/room';
import { createGameServer, type ServerOptions } from '../src/server';

export class Client {
  socket: Socket;
  lobby: LobbyView | null = null;
  game: GameEnvelope | null = null;
  events: LogEntry[] = [];
  kicked = false;
  session: { code: string; playerId: string; token: string } | null = null;
  constructor(url: string) {
    this.socket = io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    this.socket.on('lobby', (l) => (this.lobby = l));
    this.socket.on('game', (g: GameEnvelope) => { this.game = g; this.events = g.reset ? g.events.slice() : this.events.concat(g.events); });
    this.socket.on('kicked', () => (this.kicked = true));
  }
  ready() { return new Promise<void>((res) => (this.socket.connected ? res() : this.socket.once('connect', () => res()))); }
  call(event: string, data?: unknown): Promise<any> { return new Promise((res) => this.socket.emit(event, data, res)); }
  async create(name: string, settings?: unknown) { await this.ready(); const r = await this.call('room:create', { name, settings }); if (r.ok) this.session = r; return r; }
  async join(code: string, name: string) { await this.ready(); const r = await this.call('room:join', { code, name }); if (r.ok) this.session = r; return r; }
  async until<T>(fn: () => T | false | null | undefined, ms = 4000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout waiting for condition'); await new Promise((r) => setTimeout(r, 15)); }
  }
  act(action: unknown, id = Math.random().toString(36).slice(2)) { return this.call('game:action', { id, action }); }
  close() { this.socket.close(); }
}

export async function boot(opts: ServerOptions = {}) {
  const server = createGameServer({ botDelayMs: 0, reconnectWindowMs: 60_000, minTurnTimerSec: 1, ...opts });
  const port = await server.listen(0);
  const url = `http://localhost:${port}`;
  const clients: Client[] = [];
  const client = () => { const c = new Client(url); clients.push(c); return c; };
  return { server, url, client, async stop() { clients.forEach((c) => c.close()); await server.close(); } };
}
