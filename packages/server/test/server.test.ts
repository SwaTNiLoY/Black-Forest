import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { edgeKey, hexCenter, hexCorners, hexDistance, hexKey } from '@bf/shared';
import { boot } from './helpers';

let ctx: Awaited<ReturnType<typeof boot>>;
afterEach(async () => { await ctx?.stop(); });

const settings = { shuffleOrder: false };

async function twoPlayerGame(extra: object = {}) {
  ctx = await boot();
  const a = ctx.client(), b = ctx.client();
  const created = await a.create('Alice', { ...settings, maxPlayers: 2, ...extra });
  await b.join(created.code, 'Bob');
  await b.call('room:ready', { ready: true });
  const started = await a.call('room:start');
  expect(started.ok).toBe(true);
  await a.until(() => a.game); await b.until(() => b.game);
  return { a, b, code: created.code as string };
}

describe('lobby', () => {
  it('creates, joins, readies, enforces limits and starts', async () => {
    ctx = await boot();
    const a = ctx.client(), b = ctx.client(), c = ctx.client();
    const r = await a.create('Alice', { maxPlayers: 2, victoryPoints: 12 });
    expect(r.ok).toBe(true); expect(r.code).toHaveLength(5); expect(r.inviteUrl).toContain(`room=${r.code}`);
    expect((await a.call('room:start')).error).toMatch(/at least 2/);
    expect((await b.join(r.code.toLowerCase(), 'Alice')).ok).toBe(true); // case-insensitive code, duplicate name made unique
    await a.until(() => a.lobby?.members.length === 2);
    expect(a.lobby!.members.map((m) => m.name)).toEqual(['Alice', 'Alice 2']);
    expect(new Set(a.lobby!.members.map((m) => m.color)).size).toBe(2);
    expect((await a.call('room:start')).error).toMatch(/not ready/);
    expect((await c.join(r.code, 'Carl')).error).toMatch(/full/);
    expect((await c.join('NOPE1', 'Carl')).error).toMatch(/not found/);
    expect((await b.call('room:settings', { settings: { victoryPoints: 11 } })).error).toMatch(/host/);
    expect((await a.call('room:settings', { settings: { victoryPoints: 99 } })).error).toMatch(/10-18/);
    expect((await a.call('room:settings', { settings: { maxPlayers: 9 } })).error).toMatch(/2-8/);
    expect((await a.call('room:settings', { settings: { turnTimerSec: 0 } })).ok).toBe(false);
    await b.call('room:ready', { ready: true });
    await a.until(() => a.lobby?.canStart);
    expect((await a.call('room:start')).ok).toBe(true);
    await a.until(() => a.lobby?.inGame);
  });
  it('supports 8 players with bots and rejects malformed input', async () => {
    ctx = await boot();
    const a = ctx.client();
    await a.create('Host', { maxPlayers: 8 });
    for (let i = 0; i < 7; i++) expect((await a.call('room:addBot')).ok).toBe(true);
    expect((await a.call('room:addBot')).error).toMatch(/full/);
    expect((await a.call('room:start')).ok).toBe(true);
    const g = await a.until(() => a.game);
    expect(g.view.players).toHaveLength(8);
    expect(new Set(g.view.players.map((p) => p.color)).size).toBe(8);
    const x = ctx.client(); await x.ready();
    expect((await x.call('game:action', { id: '1', action: { type: 'roll' } })).error).toMatch(/Join a room/);
    expect((await x.call('room:create', { name: 5 })).error).toMatch(/Name/);
    expect((await x.call('room:create', 'bad' as never)).ok).toBe(false);
  });
});

describe('in-game networking', () => {
  it('sends synchronized, fog-safe views and validates every action on the server', async () => {
    const { a, b } = await twoPlayerGame();
    expect(a.game!.view.version).toBe(b.game!.view.version);
    expect(a.game!.view.tiles).toEqual(b.game!.view.tiles);
    expect(a.game!.view.tiles.every((t) => t.island === 'main')).toBe(true);
    expect(a.game!.view.fog.length).toBeGreaterThan(0);
    expect(a.lobby!.members[0]!.color).toBe(a.game!.view.players[0]!.color); // lobby colours preserved
    expect(JSON.stringify(a.game)).not.toContain('"island":"i1"');
    // out of turn / wrong phase / duplicate / invalid location
    const tiles = a.game!.view.tiles;
    const t0 = tiles[0]!, far = tiles.find((t) => hexDistance(hexKey(t.q, t.r), hexKey(t0.q, t0.r)) >= 3)!;
    const v0 = hexCorners(hexKey(t0.q, t0.r))[0]!, e0 = edgeKey(v0, hexCorners(hexKey(t0.q, t0.r))[1]!);
    expect((await b.act({ type: 'setupSettlement', vertex: v0 })).error).toMatch(/turn/);
    expect((await a.act({ type: 'roll' })).error).toMatch(/Not allowed/);
    expect((await a.act({ type: 'setupSettlement', vertex: '999,999' })).error).toMatch(/Invalid/);
    expect((await a.act({ type: 'bogus' })).ok).toBe(false);
    expect((await a.call('game:action', { action: { type: 'roll' } })).error).toMatch(/action id/);
    const ok = await a.act({ type: 'setupSettlement', vertex: v0 }, 'dup-1');
    expect(ok.ok).toBe(true);
    expect((await a.act({ type: 'setupSettlement', vertex: v0 }, 'dup-1')).error).toMatch(/Duplicate/);
    expect((await a.act({ type: 'setupRoad', edge: e0 })).ok).toBe(true);
    await b.until(() => b.game!.view.players[0]!.settlements.includes(v0));
    await a.until(() => a.game!.view.current === b.session!.playerId && a.game!.view.version === b.game!.view.version);
    // events are logged
    expect(b.events.some((e) => e.ev.type === 'buildSettlement')).toBe(true);
    void far; void hexCenter;
  });

  it('restores state after reconnect, rejects bad tokens and kicks duplicate tabs', async () => {
    const { a, b, code } = await twoPlayerGame();
    const bs = b.session!;
    b.socket.close();
    await a.until(() => a.game!.connected[bs.playerId] === false);
    const t0 = a.game!.view.tiles[0]!;
    const v0 = hexCorners(hexKey(t0.q, t0.r))[0]!;
    await a.act({ type: 'setupSettlement', vertex: v0 });
    await a.act({ type: 'setupRoad', edge: edgeKey(v0, hexCorners(hexKey(t0.q, t0.r))[1]!) });
    const b2 = ctx.client(); await b2.ready();
    expect((await b2.call('room:rejoin', { code, playerId: bs.playerId, token: 'wrong' })).ok).toBe(false);
    expect((await b2.call('room:rejoin', { code, playerId: bs.playerId, token: bs.token })).ok).toBe(true);
    const g = await b2.until(() => b2.game);
    expect(g.view.you).toBe(bs.playerId);
    expect(g.view.players[0]!.settlements).toEqual([v0]);
    expect(g.view.version).toBe(a.game!.view.version);
    expect(b2.events.some((e) => e.ev.type === 'buildSettlement')).toBe(true); // log replayed on rejoin
    await a.until(() => a.game!.connected[bs.playerId] === true);
    // second tab with same token takes over; first is kicked
    const b3 = ctx.client(); await b3.ready();
    expect((await b3.call('room:rejoin', { code, playerId: bs.playerId, token: bs.token })).ok).toBe(true);
    await b2.until(() => b2.kicked);
  });
});

describe('automation', () => {
  it('plays for a player who runs out of turn time', async () => {
    ctx = await boot();
    const a = ctx.client(); const r = await a.create('Idle', { maxPlayers: 2, turnTimerSec: 1, shuffleOrder: false });
    await a.call('room:addBot');
    await a.call('room:start');
    const g = await a.until(() => (a.game?.deadline ? a.game : null));
    expect(g.deadline!).toBeGreaterThan(Date.now() - 500);
    await a.until(() => a.events.some((e) => e.ev.type === 'timeout'), 5000);
    await a.until(() => a.game!.view.players.some((p) => p.settlements.length > 0), 5000);
    void r;
  });

  it('hands a disconnected player to a bot after the reconnect window and finishes whole games', async () => {
    for (const [humans, bots] of [[1, 2], [1, 7]] as const) {
      ctx = await boot({ reconnectWindowMs: 0 });
      const a = ctx.client(); const r = await a.create('Quitter', { maxPlayers: humans + bots });
      for (let i = 0; i < bots; i++) await a.call('room:addBot');
      expect((await a.call('room:start')).ok).toBe(true);
      a.socket.close(); // seat is taken over by a bot immediately
      const room = ctx.server.rooms.get(r.code)!;
      const start = Date.now();
      while (room.game!.step !== 'finished' && Date.now() - start < 60000) await new Promise((res) => setTimeout(res, 50));
      expect(room.game!.step, `${humans + bots} players`).toBe('finished');
      expect(room.game!.winner).toBeTruthy();
      await ctx.stop();
    }
  }, 150000);
});

describe('persistence', () => {
  it('restores rooms after a server restart and lets players rejoin', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bf-'));
    ctx = await boot({ dataDir: dir });
    const a = ctx.client(); const r = await a.create('Alice', { maxPlayers: 2, shuffleOrder: false });
    await a.call('room:addBot'); await a.call('room:start');
    const before = await a.until(() => a.game);
    const t0 = before.view.tiles[0]!; const v0 = hexCorners(hexKey(t0.q, t0.r))[0]!;
    await a.act({ type: 'setupSettlement', vertex: v0 });
    await new Promise((res) => setTimeout(res, 700));
    const sess = a.session!;
    await ctx.stop();
    ctx = await boot({ dataDir: dir });
    const a2 = ctx.client(); await a2.ready();
    expect((await a2.call('room:rejoin', { code: r.code, playerId: sess.playerId, token: sess.token })).ok).toBe(true);
    const g = await a2.until(() => a2.game);
    expect(g.view.players.find((p) => p.id === sess.playerId)!.settlements).toContain(v0);
  });
});

describe('chat and pacing', () => {
  it('delivers chat to everyone, trims input and replays history on rejoin', async () => {
    ctx = await boot();
    const a = ctx.client(), b = ctx.client();
    const got: any[] = []; b.socket.on('chat', (m) => got.push(m));
    const r = await a.create('Alice', { maxPlayers: 2 });
    await b.join(r.code, 'Bob');
    expect((await a.call('chat:send', { text: '  hello <b>there</b>  ' })).ok).toBe(true);
    expect((await a.call('chat:send', { text: '   ' })).ok).toBe(false);
    expect((await a.call('chat:send', { text: 5 })).ok).toBe(false);
    await b.until(() => got.length === 1);
    expect(got[0]).toMatchObject({ name: 'Alice', text: 'hello <b>there</b>' });
    const hist: any[][] = [];
    const b2 = ctx.client(); b2.socket.on('chat:history', (h) => hist.push(h)); await b2.ready();
    await b2.call('room:rejoin', { code: r.code, playerId: b.session!.playerId, token: b.session!.token });
    await b2.until(() => hist.length);
    expect(hist[0]!.map((m) => m.text)).toEqual(['hello <b>there</b>']);
  });
  it('marks real bots in the game envelope so clients can show robot avatars', async () => {
    ctx = await boot();
    const a = ctx.client(); await a.create('Host', { maxPlayers: 2 }); await a.call('room:addBot'); await a.call('room:start');
    const g = await a.until(() => a.game);
    const botId = g.view.players.find((p) => p.id !== g.view.you)!.id;
    expect(g.bots[botId]).toBe(true); expect(g.bots[g.view.you]).toBe(false);
  });
});
