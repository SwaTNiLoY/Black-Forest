import { useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Action, ChatMessage, GameEnvelope, LobbyView, LogEntry, RoomSettings } from '@bf/shared';
import { play } from './audio';

/** Structural sharing: keep the previous object wherever the new data is deeply equal, so memoised UI can skip work. */
export function reuse<T>(prev: T, next: T): T {
  if (prev === next || prev === undefined || prev === null || next === null || typeof prev !== 'object' || typeof next !== 'object') return next;
  if (Array.isArray(prev) !== Array.isArray(next)) return next;
  if (Array.isArray(next)) {
    const p = prev as unknown as unknown[], out = (next as unknown[]).map((x, i) => reuse(p[i], x));
    return (out.length === p.length && out.every((x, i) => x === p[i]) ? prev : out) as T;
  }
  const p = prev as Record<string, unknown>, n = next as Record<string, unknown>, keys = Object.keys(n), out: Record<string, unknown> = {};
  let same = keys.length === Object.keys(p).length;
  for (const k of keys) { out[k] = reuse(p[k], n[k]); if (out[k] !== p[k]) same = false; }
  return (same ? prev : out) as T;
}

export interface Session { code: string; playerId: string; token: string; /** the player left on purpose; a bot plays until they return */ away?: boolean }
export interface Toast { id: number; text: string; kind: 'error' | 'info' }
export interface AppState {
  status: 'connecting' | 'online' | 'offline';
  session: Session | null;
  lobby: LobbyView | null;
  game: GameEnvelope | null;
  log: LogEntry[];
  chat: ChatMessage[];
  toasts: Toast[];
  /** serverTime - clientTime, for countdowns */
  skew: number;
  kicked: string | null;
  prefs: { fastBuild: boolean };
  /** island ids revealed during this session (drives the fog-lift animation) */
  lastReveal: { island: string; at: number } | null;
}

const SESSION_KEY = 'bf.session';
const load = (): Session | null => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null'); } catch { return null; } };
const FAST_KEY = 'bf.fastBuild';
const loadFast = () => { try { return localStorage.getItem(FAST_KEY) !== '0'; } catch { return true; } };
const save = (s: Session | null) => { try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } };

const nameOf = (g: GameEnvelope, id: string) => g.view.players.find((p) => p.id === id)?.name ?? 'Someone';

class Store {
  state: AppState = { status: 'connecting', session: load(), lobby: null, game: null, log: [], chat: [], toasts: [], skew: 0, kicked: null, lastReveal: null, prefs: { fastBuild: loadFast() } };
  private listeners = new Set<() => void>();
  private socket: Socket | null = null;
  private toastId = 0;

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getState = () => this.state;
  private set(p: Partial<AppState>) { this.state = { ...this.state, ...p }; this.listeners.forEach((l) => l()); }

  connect(url = (import.meta.env.VITE_SERVER_URL as string | undefined) || undefined) {
    if (this.socket) return;
    const s = (this.socket = io(url as string, { transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 }));
    s.on('connect', () => {
      this.set({ status: 'online' });
      const sess = this.state.session;
      if (sess && !sess.away) void this.rejoin(sess);
    });
    s.on('disconnect', () => this.set({ status: 'offline' }));
    s.on('connect_error', () => this.set({ status: 'offline' }));
    s.on('lobby', (l: LobbyView) => this.set(l.inGame ? { lobby: l } : { lobby: l, game: null, log: [] }));
    s.on('game', (g: GameEnvelope) => this.onGame(g));
    s.on('chat', (m: ChatMessage) => this.set({ chat: [...this.state.chat, m].slice(-100) }));
    s.on('chat:history', (h: ChatMessage[]) => this.set({ chat: h }));
    s.on('kicked', (k: { reason: string }) => { this.set({ kicked: k.reason, lobby: null, game: null }); });
  }

  private onGame(raw: GameEnvelope) {
    const prev = this.state.game;
    const g: GameEnvelope = prev ? { ...raw, view: reuse(prev.view, raw.view), connected: reuse(prev.connected, raw.connected), bots: reuse(prev.bots, raw.bots), botControlled: reuse(prev.botControlled, raw.botControlled) } : raw;
    const log = g.reset ? g.events : g.events.length ? [...this.state.log, ...g.events].slice(-300) : this.state.log;
    const skew = g.serverTime - Date.now();
    let lastReveal = this.state.lastReveal;
    if (!g.reset) for (const e of g.events) {
      const t = e.ev.type;
      if (t === 'roll') play('dice');
      else if (t === 'buildRoad' || t === 'buildSettlement' || t === 'buildCity') play('build');
      else if (t === 'robber') play('robber');
      else if (t === 'trade' || t === 'bankTrade') play('trade');
      else if (t === 'islandRevealed') { play('reveal'); lastReveal = { island: String(e.ev.island), at: Date.now() }; }
      else if (t === 'gameOver') play('win');
      else if (t === 'longestRoad' && e.ev.holder) { play('road'); this.toast(`${nameOf(g, String(e.ev.holder))} has the Longest Road! (+2 VP)`, 'info'); }
      else if (t === 'largestArmy') { play('army'); this.toast(`${nameOf(g, String(e.ev.holder))} has the Largest Army! (+2 VP)`, 'info'); }
    }
    if (prev && !g.reset && g.view.current === g.view.you && prev.view.current !== g.view.you) play('turn');
    this.set({ game: g, log, skew, lastReveal });
  }

  toast(text: string, kind: Toast['kind'] = 'error') {
    const id = ++this.toastId;
    this.set({ toasts: [...this.state.toasts, { id, text, kind }] });
    if (kind === 'error') play('error');
    setTimeout(() => this.set({ toasts: this.state.toasts.filter((t) => t.id !== id) }), 4000);
  }

  private call(event: string, data?: unknown): Promise<{ ok: boolean; error?: string; [k: string]: unknown }> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) return resolve({ ok: false, error: 'Not connected to the server' });
      this.socket.timeout(8000).emit(event, data, (err: unknown, res: any) => resolve(err ? { ok: false, error: 'Server did not respond' } : res));
    });
  }
  private async withToast<T extends { ok: boolean; error?: string }>(p: Promise<T>): Promise<T> {
    const r = await p; if (!r.ok && r.error) this.toast(r.error); return r;
  }
  private adopt(r: { ok: boolean; code?: unknown; playerId?: unknown; token?: unknown }) {
    if (!r.ok) return;
    const sess: Session = { code: String(r.code), playerId: String(r.playerId), token: String(r.token) };
    save(sess); this.set({ session: sess, kicked: null, log: [] });
  }

  async createRoom(name: string, settings?: Partial<RoomSettings>) { const r = await this.withToast(this.call('room:create', { name, settings })); this.adopt(r); return r.ok; }
  async joinRoom(code: string, name: string) { const r = await this.withToast(this.call('room:join', { code: code.trim().toUpperCase(), name })); this.adopt(r); return r.ok; }
  async rejoin(sess: Session) {
    const r = await this.call('room:rejoin', { code: sess.code, playerId: sess.playerId, token: sess.token });
    if (r.ok) { const back = { code: sess.code, playerId: sess.playerId, token: sess.token }; save(back); this.set({ session: back, kicked: null }); return true; }
    // the seat is gone for good (room closed / bad token): forget it; any other failure keeps it so the player can retry
    if (/not found|Invalid session/i.test(String(r.error))) { save(null); this.set({ session: null, lobby: null, game: null }); }
    else this.toast(String(r.error ?? 'Could not reconnect'));
    return false;
  }
  /** Come back to a game you left, or whose connection dropped. */
  async returnToGame() { const s = this.state.session; return s ? this.rejoin(s) : false; }
  /** Stop trying to get back into the saved game. */
  forgetGame() { save(null); this.set({ session: null, lobby: null, game: null, kicked: null, log: [], chat: [] }); }
  ready(ready: boolean) { return this.withToast(this.call('room:ready', { ready })); }
  setSettings(settings: Partial<RoomSettings>) { return this.withToast(this.call('room:settings', { settings })); }
  addBot() { return this.withToast(this.call('room:addBot')); }
  removePlayer(playerId: string) { return this.withToast(this.call('room:remove', { playerId })); }
  start() { return this.withToast(this.call('room:start')); }
  rematch() { return this.withToast(this.call('room:rematch')); }
  /** In a running game a bot takes over and the seat stays yours (Home offers "Return to game"); in the lobby the seat is freed. */
  async leave() {
    const inGame = !!this.state.lobby?.inGame, sess = this.state.session;
    await this.call('room:leave');
    if (inGame && sess) { const away = { ...sess, away: true }; save(away); this.set({ session: away, lobby: null, game: null, log: [], chat: [] }); }
    else { save(null); this.set({ session: null, lobby: null, game: null, log: [], chat: [] }); }
  }
  sendChat(text: string) { return this.withToast(this.call('chat:send', { text })); }
  async act(action: Action) {
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const r = await this.withToast(this.call('game:action', { id, action }));
    return r.ok;
  }
  /** Close the "signed in elsewhere" notice without losing the seat: Home then offers to return to the game. */
  dismissKick() { const s = this.state.session; if (s) { const away = { ...s, away: true }; save(away); this.set({ kicked: null, session: away }); } else this.set({ kicked: null }); }
  setFastBuild(on: boolean) { try { localStorage.setItem(FAST_KEY, on ? '1' : '0'); } catch { /* ignore */ } this.set({ prefs: { fastBuild: on } }); }
}

export const store = new Store();
export function useStore<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(store.getState()));
}
