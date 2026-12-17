import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { edgeKey, hexCorners, hexKey, viewLegalRoads, viewLegalSettlements } from '@bf/shared';
import { createGameServer } from '../../server/src/server';
import { store } from '../src/store';

let server: ReturnType<typeof createGameServer>, url = '';
beforeAll(async () => { server = createGameServer({ botDelayMs: 0, reconnectWindowMs: 60_000 }); url = `http://localhost:${await server.listen(0)}`; });
afterAll(async () => { await server.close(); });
const until = async <T,>(fn: () => T | false | null | undefined, ms = 5000): Promise<T> => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 15)); } };

describe('client store against the real server', () => {
  it('creates a room, adds a bot, starts, plays setup with view-derived legal spots, and survives a reconnect', async () => {
    store.connect(url);
    await until(() => store.getState().status === 'online');
    expect(await store.createRoom('Tester', { maxPlayers: 3, shuffleOrder: false })).toBe(true);
    const lobby = await until(() => store.getState().lobby);
    expect(lobby.members).toHaveLength(1);
    expect((await store.addBot()).ok).toBe(true);
    expect((await store.setSettings({ victoryPoints: 12 })).ok).toBe(true);
    expect((await store.setSettings({ victoryPoints: 99 })).ok).toBe(false);
    expect(store.getState().toasts.some((t) => /10-18/.test(t.text))).toBe(true);
    expect((await store.start()).ok).toBe(true);
    const env = await until(() => store.getState().game);
    expect(env.view.config.victoryPoints).toBe(12);
    expect(env.view.you).toBe(store.getState().session!.playerId);
    expect(env.view.current).toBe(env.view.you); // host is first (no shuffle)
    // chat round-trip
    expect((await store.sendChat('  hello table ')).ok).toBe(true);
    await until(() => store.getState().chat.some((m) => m.text === 'hello table'));
    expect(store.getState().game!.bots[env.view.players.find((p) => p.id !== env.view.you)!.id]).toBe(true);
    // out-of-phase action is rejected and surfaces a toast
    expect(await store.act({ type: 'roll' })).toBe(false);
    // legal spots computed client-side are accepted by the server
    const v0 = viewLegalSettlements(env.view)[10]!;
    expect(await store.act({ type: 'setupSettlement', vertex: v0 })).toBe(true);
    const g1 = await until(() => { const g = store.getState().game; return g && g.view.step === 'setupRoad' ? g : null; });
    const e0 = viewLegalRoads(g1.view)[0]!;
    expect(await store.act({ type: 'setupRoad', edge: e0 })).toBe(true);
    // the bot plays its setup turns automatically and play returns to us
    await until(() => store.getState().game!.view.players.find((p) => p.id !== env.view.you)!.settlements.length >= 1);
    expect(store.getState().log.some((l) => l.ev.type === 'buildSettlement')).toBe(true);
    void edgeKey; void hexCorners; void hexKey;
    // drop the socket: the store reconnects and restores the same seat from its saved session
    const before = store.getState().session!;
    (store as unknown as { socket: { io: { engine: { close(): void } } } }).socket.io.engine.close();
    await until(() => store.getState().status === 'offline');
    await until(() => store.getState().status === 'online', 8000);
    const back = await until(() => { const g = store.getState().game; return g && g.connected[before.playerId] && store.getState().log.length ? g : null; }, 8000);
    expect(back.view.you).toBe(before.playerId);
    expect(back.view.players.find((p) => p.id === before.playerId)!.settlements).toContain(v0);
  }, 30000);

  it('leaving a running game keeps the seat; the app does not rejoin by itself while away, and "Return to game" gets control back', async () => {
    const before = store.getState().session!;
    await store.leave();
    expect(store.getState().session).toMatchObject({ code: before.code, playerId: before.playerId, token: before.token, away: true });
    expect(store.getState().game).toBeNull(); expect(store.getState().lobby).toBeNull();
    expect(localStorage.getItem('bf.session')).toContain('"away":true');
    // a connection hiccup while away must not drag the player back in
    (store as unknown as { socket: { io: { engine: { close(): void } } } }).socket.io.engine.close();
    await until(() => store.getState().status === 'offline'); await until(() => store.getState().status === 'online', 8000);
    await new Promise((r) => setTimeout(r, 300));
    expect(store.getState().lobby).toBeNull();
    // …and coming back works
    expect(await store.returnToGame()).toBe(true);
    const g = await until(() => store.getState().game);
    expect(g.view.you).toBe(before.playerId);
    expect(store.getState().session!.away).toBeUndefined();
  }, 30000);
});
