import { randomInt, randomBytes, randomUUID } from 'node:crypto';
import {
  PLAYER_COLORS, applyAction, chooseBotAction, createGame, getView, redactEvent,
  type Action, type ChatMessage, type GameEnvelope, type GameEvent, type GameState, type LobbyView, type LogEntry, type PlayerColor, type RoomSettings,
} from '@bf/shared';
export type { GameEnvelope, LobbyView, LogEntry, RoomSettings };

export class RoomError extends Error {}
const bad = (m: string): never => { throw new RoomError(m); };

export const DEFAULT_SETTINGS: RoomSettings = {
  maxPlayers: 4, victoryPoints: 10, turnTimerSec: null, isPublic: false, mapMode: 'random', shuffleOrder: true,
  discardLimit: 7, discoveryBonus: false, balancedDice: false, playerTrading: true, hideBank: false, hideHandCounts: false,
};
export const PREDEFINED_SEED = 2026;

export interface Member {
  id: string; name: string; token: string; colorIndex: number;
  ready: boolean; isBot: boolean; connected: boolean; botControlled: boolean;
  socketId: string | null; disconnectedAt: number | null;
}


export interface RoomOptions {
  botDelayMs: number; reconnectWindowMs: number; minTurnTimerSec: number;
}
export interface RoomDeps {
  emit: (socketId: string, event: string, payload: unknown) => void;
  kick: (socketId: string) => void;
  now: () => number;
  onChange: (room: Room) => void;
  opts: RoomOptions;
}

/** Cryptographically secure uniform [0,1) – used for dice, card draws and steals. */
export const secureRand = () => randomInt(0, 0x100000000) / 0x100000000;

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newRoomCode(): string {
  let s = '';
  for (let i = 0; i < 5; i++) s += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
  return s;
}

export function cleanName(x: unknown): string {
  if (typeof x !== 'string') return bad('Name required');
  const n = x.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
  if (!n) return bad('Name required');
  return n;
}

export function sanitizeSettings(patch: unknown, cur: RoomSettings, minTimer: number): RoomSettings {
  if (patch === null || typeof patch !== 'object') return bad('Invalid settings');
  const p = patch as Record<string, unknown>;
  const out = { ...cur };
  const int = (v: unknown, lo: number, hi: number, label: string) => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) bad(`${label} must be ${lo}-${hi}`);
    return v as number;
  };
  if ('maxPlayers' in p) out.maxPlayers = int(p.maxPlayers, 2, 8, 'Players');
  if ('victoryPoints' in p) out.victoryPoints = int(p.victoryPoints, 10, 18, 'Victory points');
  if ('turnTimerSec' in p) out.turnTimerSec = p.turnTimerSec === null ? null : int(p.turnTimerSec, minTimer, 600, 'Turn timer');
  if ('isPublic' in p) { if (typeof p.isPublic !== 'boolean') bad('Invalid privacy'); out.isPublic = p.isPublic as boolean; }
  if ('shuffleOrder' in p) { if (typeof p.shuffleOrder !== 'boolean') bad('Invalid setting'); out.shuffleOrder = p.shuffleOrder as boolean; }
  if ('discardLimit' in p) out.discardLimit = int(p.discardLimit, 7, 15, 'Discard limit');
  for (const k of ['discoveryBonus', 'balancedDice', 'playerTrading', 'hideBank', 'hideHandCounts'] as const) {
    if (k in p) { if (typeof p[k] !== 'boolean') bad('Invalid setting'); out[k] = p[k] as boolean; }
  }
  if ('mapMode' in p) { if (p.mapMode !== 'random' && p.mapMode !== 'predefined') bad('Invalid map mode'); out.mapMode = p.mapMode as RoomSettings['mapMode']; }
  return out;
}

export interface RoomSnapshot {
  code: string; hostId: string; settings: RoomSettings; members: Member[]; game: GameState | null;
  log: LogEntry[]; seq: number; createdAt: number;
}

export class Room {
  hostId = '';
  settings: RoomSettings = { ...DEFAULT_SETTINGS };
  members: Member[] = [];
  game: GameState | null = null;
  log: LogEntry[] = [];
  seq = 0;
  createdAt: number;
  lastActivity: number;
  deadline: number | null = null;

  private seenActions = new Map<string, string[]>();
  private actorKey = '';
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private dcTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private botFailures = 0;
  disposed = false;

  constructor(readonly code: string, private deps: RoomDeps) {
    this.createdAt = deps.now(); this.lastActivity = this.createdAt;
  }

  // ---------------------------------------------------------------- membership
  private freeColor(): number {
    const used = new Set(this.members.map((m) => m.colorIndex));
    for (let i = 0; i < PLAYER_COLORS.length; i++) if (!used.has(i)) return i;
    return bad('Room is full');
  }
  private uniqueName(name: string): string {
    let n = name, i = 2;
    while (this.members.some((m) => m.name.toLowerCase() === n.toLowerCase())) n = `${name.slice(0, 17)} ${i++}`;
    return n;
  }
  private member(id: string): Member { return this.members.find((m) => m.id === id) ?? bad('Not in this room'); }
  private assertLobby() { if (this.game) bad('The game has already started'); }

  addHuman(name: string): Member {
    this.assertLobby();
    if (this.members.length >= this.settings.maxPlayers) bad('Room is full');
    const m: Member = {
      id: randomUUID(), name: this.uniqueName(cleanName(name)), token: randomBytes(24).toString('hex'),
      colorIndex: this.freeColor(), ready: false, isBot: false, connected: false, botControlled: false, socketId: null, disconnectedAt: null,
    };
    this.members.push(m);
    if (!this.hostId) { this.hostId = m.id; m.ready = true; }
    this.touch();
    return m;
  }
  addBot(byId: string): Member {
    this.assertLobby(); this.requireHost(byId);
    if (this.members.length >= this.settings.maxPlayers) bad('Room is full');
    const n = this.members.filter((m) => m.isBot).length + 1;
    const m: Member = {
      id: randomUUID(), name: this.uniqueName(`Bot ${n}`), token: '', colorIndex: this.freeColor(), ready: true,
      isBot: true, connected: true, botControlled: true, socketId: null, disconnectedAt: null,
    };
    this.members.push(m); this.touch(); this.pushUpdate();
    return m;
  }
  private requireHost(id: string) { if (id !== this.hostId) bad('Only the host can do that'); }

  remove(byId: string, targetId: string) {
    this.assertLobby();
    const t = this.member(targetId);
    if (byId !== targetId) { this.requireHost(byId); if (targetId === this.hostId) bad('Cannot remove the host'); }
    this.dropMember(t, byId !== targetId);
  }
  private dropMember(t: Member, kicked: boolean) {
    this.members = this.members.filter((m) => m !== t);
    this.clearDc(t.id);
    if (t.socketId) { if (kicked) this.deps.emit(t.socketId, 'kicked', { reason: 'Removed by host' }); }
    if (t.id === this.hostId) {
      const next = this.members.find((m) => !m.isBot);
      if (next) { this.hostId = next.id; next.ready = true; } else this.hostId = '';
    }
    this.touch(); this.pushUpdate();
  }
  /** Leave a room. In the lobby the seat is freed; in a running game a bot plays it and the player can return. */
  leave(id: string) {
    const m = this.member(id);
    if (!this.game) return this.dropMember(m, false);
    // a bot plays the seat while the player is away; the seat (and its token) is kept, so they can come back any time
    m.botControlled = true; m.connected = false; m.socketId = null; m.disconnectedAt = this.deps.now(); this.clearDc(id);
    if (id === this.hostId) { const nx = this.members.find((x) => !x.isBot && x.id !== id && x.connected); if (nx) this.hostId = nx.id; }
    this.afterChange();
  }

  setReady(id: string, ready: boolean) { this.assertLobby(); this.member(id).ready = !!ready; this.touch(); this.pushUpdate(); }
  updateSettings(id: string, patch: unknown) {
    this.assertLobby(); this.requireHost(id);
    const next = sanitizeSettings(patch, this.settings, this.deps.opts.minTurnTimerSec);
    if (next.maxPlayers < this.members.length) bad('More players have already joined than that');
    this.settings = next; this.touch(); this.pushUpdate();
  }

  // ---------------------------------------------------------------- connections
  connect(id: string, socketId: string) {
    const m = this.member(id);
    if (m.socketId && m.socketId !== socketId) this.deps.kick(m.socketId); // duplicate tab
    m.socketId = socketId; m.connected = true; m.disconnectedAt = null;
    this.clearDc(id);
    if (this.game && m.botControlled && m.token) m.botControlled = false; // control returns to the human
    this.touch();
    if (this.game) this.schedule();
    this.sendTo(m, true);
    this.pushUpdate();
    if (this.game) this.deps.onChange(this);
  }
  disconnect(socketId: string) {
    const m = this.members.find((x) => x.socketId === socketId);
    if (!m) return;
    m.socketId = null; m.connected = false; m.disconnectedAt = this.deps.now();
    this.touch(); this.pushUpdate();
    const win = this.deps.opts.reconnectWindowMs;
    const fire = () => {
      this.dcTimers.delete(m.id);
      if (m.connected || this.disposed) return;
      if (this.game) { m.botControlled = true; this.afterChange(); }
      else this.dropMember(m, false);
    };
    if (win <= 0) fire(); else this.dcTimers.set(m.id, setTimeout(fire, win));
  }
  private clearDc(id: string) { const t = this.dcTimers.get(id); if (t) { clearTimeout(t); this.dcTimers.delete(id); } }

  // ---------------------------------------------------------------- start / game
  startBlockedReason(): string | null {
    if (this.game) return 'Game already started';
    if (this.members.length < 2) return 'Need at least 2 players';
    const lag = this.members.find((m) => !m.isBot && m.id !== this.hostId && !m.ready);
    if (lag) return `${lag.name} is not ready`;
    const off = this.members.find((m) => !m.isBot && !m.connected);
    if (off) return `${off.name} is disconnected`;
    return null;
  }
  start(byId: string) {
    this.requireHost(byId);
    const why = this.startBlockedReason();
    if (why) bad(why);
    const s = this.settings;
    const colors: Record<string, PlayerColor> = {};
    this.members.forEach((m) => (colors[m.id] = PLAYER_COLORS[m.colorIndex]!));
    this.game = createGame({
      id: this.code, players: this.members.map((m) => ({ id: m.id, name: m.name })),
      victoryPoints: s.victoryPoints, turnTimerSec: s.turnTimerSec,
      mapSeed: s.mapMode === 'predefined' ? PREDEFINED_SEED : randomInt(1, 2 ** 31 - 1),
      shufflePlayers: s.shuffleOrder, colors, rand: secureRand,
      rules: { discardLimit: s.discardLimit, discoveryBonus: s.discoveryBonus, balancedDice: s.balancedDice, playerTrading: s.playerTrading, hideBank: s.hideBank, hideHandCounts: s.hideHandCounts },
    });
    this.log = []; this.seq = 0; this.seenActions.clear(); this.actorKey = '';
    this.logEvents([{ type: 'gameStart', order: this.game.order }]);
    this.touch(); this.pushLobby(); this.afterChange();
  }
  rematch(byId: string) {
    this.requireHost(byId);
    if (!this.game || this.game.step !== 'finished') bad('The game is not over');
    this.clearTimers();
    this.game = null; this.log = []; this.deadline = null; this.actorKey = '';
    this.members = this.members.filter((m) => m.isBot || m.token);
    for (const m of this.members) { m.ready = m.isBot || m.id === this.hostId; m.botControlled = m.isBot; }
    this.touch(); this.pushUpdate();
  }

  dispatch(id: string, actionId: unknown, action: Action) {
    const g = this.game ?? bad('No game in progress');
    if (typeof actionId !== 'string' || actionId.length < 1 || actionId.length > 64) bad('Missing action id');
    const m = this.member(id);
    const seen = this.seenActions.get(id) ?? [];
    if (seen.includes(actionId as string)) bad('Duplicate action ignored');
    seen.push(actionId as string); if (seen.length > 50) seen.shift();
    this.seenActions.set(id, seen);
    void m;
    const r = applyAction(g, id, action, secureRand);
    if (!r.ok) bad(r.error);
    if (r.ok) this.commit(r.state, r.events);
  }
  private lastTypes = new Set<string>();
  private commit(state: GameState, events: GameEvent[]) {
    this.game = state;
    this.lastTypes = new Set(events.map((e) => e.type));
    this.logEvents(events);
    this.touch();
    this.afterChange();
  }
  private logEvents(events: GameEvent[]) {
    const t = this.deps.now();
    for (const ev of events) this.log.push({ seq: ++this.seq, t, ev });
    if (this.log.length > 600) this.log.splice(0, this.log.length - 600);
    if (events.length) this.pendingEvents.push(...this.log.slice(-events.length));
  }
  private pendingEvents: LogEntry[] = [];

  // ---------------------------------------------------------------- automation (bots, timeouts)
  private isAuto(id: string) { const m = this.members.find((x) => x.id === id); return !m || m.isBot || m.botControlled; }
  private pendingActors(): string[] {
    const g = this.game;
    if (!g || g.step === 'finished') return [];
    return g.step === 'discard' ? Object.keys(g.discard) : [g.current];
  }
  private clearTimers() {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    if (this.botTimer) clearTimeout(this.botTimer);
    this.turnTimer = this.botTimer = null;
  }
  private afterChange(broadcast = true) {
    this.schedule();
    if (broadcast) this.pushGame();
    this.deps.onChange(this);
  }
  private schedule() {
    if (this.disposed) return;
    const g = this.game;
    if (!g || g.step === 'finished') { this.clearTimers(); this.deadline = null; return; }
    const actors = this.pendingActors();
    // turn timer: restarted whenever the set of people we are waiting for changes
    const key = `${g.turnNumber}|${g.step}|${actors.join(',')}|${g.setup.index}`;
    const humans = actors.filter((a) => !this.isAuto(a));
    if (key !== this.actorKey) {
      this.actorKey = key;
      if (this.turnTimer) clearTimeout(this.turnTimer);
      this.turnTimer = null; this.deadline = null;
      const sec = this.settings.turnTimerSec;
      if (sec && humans.length) {
        this.deadline = this.deps.now() + sec * 1000;
        this.turnTimer = setTimeout(() => this.onTimeout(key), sec * 1000);
      }
    } else if (!humans.length && this.turnTimer) {
      clearTimeout(this.turnTimer); this.turnTimer = null; this.deadline = null;
    }
    // bots
    if (this.botTimer) { clearTimeout(this.botTimer); this.botTimer = null; }
    if (this.botActor()) this.botTimer = setTimeout(() => this.botStep(), this.paceDelay());
  }
  /** Give players time to watch: dice, robber and discoveries get a longer pause than ordinary moves. */
  private paceDelay(): number {
    const base = this.deps.opts.botDelayMs;
    if (base <= 0) return 0;
    const t = this.lastTypes;
    if (t.has('roll')) return base * 1.7;
    if (t.has('robber') || t.has('steal') || t.has('islandRevealed') || t.has('playKnight')) return base * 1.5;
    if (t.has('turn')) return base * 1.2;
    return base;
  }
  private botActor(): { id: string } | null {
    const g = this.game!;
    for (const a of this.pendingActors()) if (this.isAuto(a)) return { id: a };
    if (g.step === 'main' && g.trade) {
      const t = g.trade;
      const audience = t.to ?? g.order.filter((x) => x !== t.from);
      const answered = (x: string) => t.rejectedBy.includes(x) || t.accepted.some((a) => a.id === x) || t.counters.some((c) => c.from === x);
      const b = audience.find((x) => this.isAuto(x) && !answered(x) && x !== t.from);
      if (b) return { id: b };
    }
    return null;
  }
  private botStep() {
    this.botTimer = null;
    const g = this.game;
    if (!g || g.step === 'finished' || this.disposed) return;
    const actor = this.botActor();
    if (!actor) return;
    const a = chooseBotAction(g, actor.id, Math.random);
    const r = a ? applyAction(g, actor.id, a, secureRand) : null;
    if (r && r.ok) { this.botFailures = 0; this.commit(r.state, r.events); return; }
    // never loop forever on a bot bug: fall back to ending the turn, then give up
    if (++this.botFailures > 3) { console.error(`[room ${this.code}] bot stuck at step ${g.step}:`, r && !r.ok ? r.error : 'no action'); return; }
    if (g.step === 'main' && g.current === actor.id) {
      const e = applyAction(g, actor.id, { type: 'endTurn' }, secureRand);
      if (e.ok) { this.commit(e.state, e.events); return; }
    }
    this.botTimer = setTimeout(() => this.botStep(), 250);
  }
  /** Human ran out of time: play for them until their turn (or obligation) is over. */
  private onTimeout(key: string) {
    this.turnTimer = null;
    const g0 = this.game;
    if (!g0 || key !== this.actorKey || g0.step === 'finished') return;
    let s = g0; const events: GameEvent[] = [];
    const humans = this.pendingActors().filter((a) => !this.isAuto(a));
    for (const pid of humans) {
      events.push({ type: 'timeout', player: pid });
      for (let i = 0; i < 80; i++) {
        const stillDiscarding = s.step === 'discard' && s.discard[pid];
        if (s.step === 'finished' || (s.current !== pid && !stillDiscarding)) break;
        const a = chooseBotAction(s, pid, Math.random);
        if (!a) break;
        const r = applyAction(s, pid, a, secureRand);
        if (!r.ok) { // hard fallback so a stuck player cannot freeze the table
          const e = applyAction(s, pid, { type: 'endTurn' }, secureRand);
          if (!e.ok) break;
          s = e.state; events.push(...e.events); break;
        }
        s = r.state; events.push(...r.events);
        if (s.step === 'discard' && !s.discard[pid]) break;
        if (stillDiscarding) break;
      }
    }
    this.commit(s, events);
  }

  // ---------------------------------------------------------------- chat
  chatLog: ChatMessage[] = [];
  private chatSeq = 0;
  chat(id: string, text: unknown) {
    const m = this.member(id);
    if (typeof text !== 'string') bad('Message required');
    const clean = (text as string).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
    if (!clean) bad('Message required');
    const msg: ChatMessage = { id: ++this.chatSeq, from: m.id, name: m.name, text: clean, t: this.deps.now() };
    this.chatLog.push(msg); if (this.chatLog.length > 100) this.chatLog.shift();
    for (const x of this.members) if (x.socketId) this.deps.emit(x.socketId, 'chat', msg);
    this.touch();
  }

  // ---------------------------------------------------------------- views / broadcast
  lobbyView(viewer: string): LobbyView {
    return {
      code: this.code, hostId: this.hostId, you: viewer, settings: this.settings, inGame: !!this.game,
      members: this.members.map((m) => ({ id: m.id, name: m.name, color: PLAYER_COLORS[m.colorIndex]!, ready: m.ready, isBot: m.isBot, connected: m.connected, isHost: m.id === this.hostId })),
      canStart: !this.startBlockedReason(), startBlockedReason: this.startBlockedReason(),
    };
  }
  gameEnvelope(viewer: string, events: LogEntry[], reset: boolean): GameEnvelope {
    const connected: Record<string, boolean> = {}, bc: Record<string, boolean> = {}, bots: Record<string, boolean> = {};
    for (const m of this.members) { connected[m.id] = m.connected; bc[m.id] = m.botControlled && !m.isBot; bots[m.id] = m.isBot; }
    return {
      view: getView(this.game!, viewer), connected, botControlled: bc, bots, deadline: this.deadline, serverTime: this.deps.now(),
      events: events.map((e) => ({ ...e, ev: redactEvent(e.ev, viewer) })), reset,
    };
  }
  private sendTo(m: Member, reset: boolean) {
    if (!m.socketId) return;
    this.deps.emit(m.socketId, 'lobby', this.lobbyView(m.id));
    if (reset) this.deps.emit(m.socketId, 'chat:history', this.chatLog);
    if (this.game) this.deps.emit(m.socketId, 'game', this.gameEnvelope(m.id, reset ? this.log.slice(-150) : this.pendingEvents, reset));
  }
  pushLobby() {
    for (const m of this.members) if (m.socketId) this.deps.emit(m.socketId, 'lobby', this.lobbyView(m.id));
  }
  pushUpdate() { this.pushLobby(); if (this.game) this.pushGame(true); }
  private pushGame(presenceOnly = false) {
    if (!this.game) return;
    const events = presenceOnly ? [] : this.pendingEvents;
    for (const m of this.members) if (m.socketId) this.deps.emit(m.socketId, 'game', this.gameEnvelope(m.id, events, false));
    if (!presenceOnly) this.pendingEvents = [];
  }
  private touch() { this.lastActivity = this.deps.now(); }
  humansConnected() { return this.members.some((m) => !m.isBot && m.connected); }

  // ---------------------------------------------------------------- persistence
  snapshot(): RoomSnapshot {
    return { code: this.code, hostId: this.hostId, settings: this.settings, members: this.members.map((m) => ({ ...m, socketId: null, connected: m.isBot })), game: this.game, log: this.log, seq: this.seq, createdAt: this.createdAt };
  }
  static restore(snap: RoomSnapshot, deps: RoomDeps): Room {
    const r = new Room(snap.code, deps);
    r.hostId = snap.hostId; r.settings = { ...DEFAULT_SETTINGS, ...snap.settings }; r.members = snap.members; r.game = snap.game; r.log = snap.log; r.seq = snap.seq; r.createdAt = snap.createdAt;
    // everyone is offline after a restart; give humans the normal reconnect window
    for (const m of r.members) if (!m.isBot) m.connected = false;
    if (r.game) {
      for (const m of r.members) if (!m.isBot) r.dcTimers.set(m.id, setTimeout(() => { if (!m.connected) { m.botControlled = true; r.afterChange(); } }, Math.max(deps.opts.reconnectWindowMs, 1)));
      r.schedule();
    }
    return r;
  }
  authenticate(id: string, token: string): Member {
    const m = this.members.find((x) => x.id === id);
    if (!m || m.isBot || !m.token || m.token !== token) return bad('Invalid session');
    return m;
  }
  dispose() {
    this.disposed = true; this.clearTimers();
    for (const t of this.dcTimers.values()) clearTimeout(t);
    this.dcTimers.clear();
  }
}
