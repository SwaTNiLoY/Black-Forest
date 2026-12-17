import { getBoard } from './board';
import { GameError, fail } from './errors';
import { edgeEnds, hexCorners } from './geometry';
import { addHand, cleanHand, covers, emptyHand, handTotal, isResource, subHand } from './hands';
import { generateMap } from './mapgen';
import { holderRand, shuffle } from './rng';
import {
  PLAYER_COLORS, RESOURCES, TERRAIN_RESOURCE,
  type Action, type ActionResult, type DevCardType, type GameConfig, type GameEvent, type GameState,
  type HexKey, type PlayerColor, type PlayerState, type Rand, type Resource, type ResourceHand, type Tile,
} from './types';

export const COSTS = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
  city: { wheat: 2, ore: 3 },
  dev: { sheep: 1, wheat: 1, ore: 1 },
} as const;
export const LIMITS = { roads: 15, settlements: 5, cities: 4 } as const;

// ------------------------------------------------------------------ setup

/**
 * Bank sizes by table size (the bank grows with the table so big games do not run dry):
 *   2–4 players:  19 of each resource; 25 development cards = 14 Knight, 5 Victory Point, 2 Road Building, 2 Year of Plenty, 2 Monopoly
 *   5–6 players:  24 of each resource; 34 development cards = 20 Knight, 5 Victory Point, 3 + 3 + 3 progress cards
 *   7–8 players:  30 of each resource; 43 development cards = 25 Knight, 6 Victory Point, 4 + 4 + 4 progress cards
 */
export function supplyFor(playerCount: number): GameConfig['supply'] {
  if (playerCount <= 4) return { resource: 19, knight: 14, roadBuilding: 2, yearOfPlenty: 2, monopoly: 2, victoryPoint: 5 }; // 25 cards
  if (playerCount <= 6) return { resource: 24, knight: 20, roadBuilding: 3, yearOfPlenty: 3, monopoly: 3, victoryPoint: 5 }; // 34 cards
  return { resource: 30, knight: 25, roadBuilding: 4, yearOfPlenty: 4, monopoly: 4, victoryPoint: 6 }; // 43 cards
}
export const devDeckSize = (s: GameConfig['supply']) => s.knight + s.roadBuilding + s.yearOfPlenty + s.monopoly + s.victoryPoint;

export interface NewGameOptions {
  id: string;
  players: Array<{ id: string; name: string }>;
  victoryPoints?: number;
  mapSeed?: number;
  turnTimerSec?: number | null;
  shufflePlayers?: boolean;
  /** optional house rules */
  rules?: Partial<Pick<GameConfig, 'discardLimit' | 'discoveryBonus' | 'balancedDice' | 'playerTrading' | 'hideBank' | 'hideHandCounts'>>;
  /** keep lobby colours (player id -> colour); defaults to seat order */
  colors?: Record<string, PlayerColor>;
  rand?: Rand;
}

export function createGame(o: NewGameOptions): GameState {
  const n = o.players.length;
  if (n < 2 || n > 8) throw new GameError('Black Forest supports 2-8 players');
  if (new Set(o.players.map((p) => p.id)).size !== n) throw new GameError('Duplicate player ids');
  const vp = o.victoryPoints ?? 10;
  if (!Number.isInteger(vp) || vp < 10 || vp > 18) throw new GameError('Victory target must be 10-18');
  const dl = o.rules?.discardLimit ?? 7;
  if (!Number.isInteger(dl) || dl < 7 || dl > 15) throw new GameError('Discard limit must be 7-15');
  const mapSeed = o.mapSeed ?? Math.floor(Math.random() * 2 ** 31);
  const supply = supplyFor(n);
  const map = generateMap(n, mapSeed);
  const holder = { rng: (mapSeed ^ 0x9e3779b9) >>> 0 };
  const rand = o.rand ?? holderRand(holder);
  const seated = o.shufflePlayers === false ? o.players.slice() : shuffle(o.players.slice(), rand);
  const players: PlayerState[] = seated.map((p, seat) => ({
    id: p.id, name: p.name, color: o.colors?.[p.id] ?? PLAYER_COLORS[seat]!, seat, resources: emptyHand(), devCards: [],
    playedKnights: 0, roads: [], settlements: [], cities: [],
  }));
  const deck: DevCardType[] = [];
  const push = (t: DevCardType, c: number) => { for (let i = 0; i < c; i++) deck.push(t); };
  push('knight', supply.knight); push('roadBuilding', supply.roadBuilding); push('yearOfPlenty', supply.yearOfPlenty);
  push('monopoly', supply.monopoly); push('victoryPoint', supply.victoryPoint);
  shuffle(deck, rand);
  const order = players.map((p) => p.id);
  const bank = emptyHand();
  for (const r of RESOURCES) bank[r] = supply.resource;
  return {
    version: 0, id: o.id,
    config: {
      playerCount: n, victoryPoints: vp, mapSeed, turnTimerSec: o.turnTimerSec ?? null, supply,
      discardLimit: o.rules?.discardLimit ?? 7, discoveryBonus: o.rules?.discoveryBonus ?? false, balancedDice: o.rules?.balancedDice ?? false,
      playerTrading: o.rules?.playerTrading ?? true, hideBank: o.rules?.hideBank ?? false, hideHandCounts: o.rules?.hideHandCounts ?? false,
    },
    map, revealed: [], players, order,
    setup: { index: 0, seq: [...order, ...order.slice().reverse()], lastSettlement: null },
    current: order[0]!, step: 'setupSettlement', turnNumber: 0, dice: null, robber: map.startRobber,
    bank, devDeck: deck, devPlayedThisTurn: false, devPlayed: [], diceBag: [], freeRoads: 0, discard: {}, trade: null, nextId: 1,
    longestRoad: { holder: null, length: 0 }, largestArmy: { holder: null }, winner: null,
    rng: holder.rng,
  };
}

export function cloneState(s: GameState): GameState {
  const { map, ...rest } = s;
  const c = structuredClone(rest) as Omit<GameState, 'map'>;
  return { ...c, map };
}

// ------------------------------------------------------------------ queries

export const getPlayer = (s: GameState, id: string): PlayerState => s.players.find((p) => p.id === id) ?? fail('Unknown player');
export const isIslandRevealed = (s: GameState, island: string) => island === 'main' || island === 'strait' || s.revealed.includes(island);
const isRevealedLand = (s: GameState, t: Tile | undefined) => !!t && t.terrain !== 'sea' && isIslandRevealed(s, t.island);
/** land you can build on: the desert island is a scenic rock in the lake, not a place to settle */
const isBuildable = (s: GameState, t: Tile | undefined) => isRevealedLand(s, t) && t!.terrain !== 'desert';

export function occupancy(s: GameState): Map<string, { pid: string; type: 'settlement' | 'city' }> {
  const m = new Map<string, { pid: string; type: 'settlement' | 'city' }>();
  for (const p of s.players) {
    p.settlements.forEach((v) => m.set(v, { pid: p.id, type: 'settlement' }));
    p.cities.forEach((v) => m.set(v, { pid: p.id, type: 'city' }));
  }
  return m;
}
const allRoads = (s: GameState) => new Set(s.players.flatMap((p) => p.roads));

function settlementSpots(s: GameState, pid: string, strict: boolean): string[] {
  const p = getPlayer(s, pid), b = getBoard(s.map), occ = occupancy(s);
  const setup = s.step === 'setupSettlement';
  if (p.settlements.length >= LIMITS.settlements) return [];
  const mine = new Set(p.roads.flatMap(edgeEnds));
  const out: string[] = [];
  for (const [v, info] of b.vertices) {
    if (occ.has(v) || !info.hexes.some((h) => isBuildable(s, b.tiles.get(h)))) continue;
    if (strict && info.hexes.some((h) => !isIslandRevealed(s, b.tiles.get(h)!.island))) continue; // no building next to an uncovered cloud
    if (info.adj.some((a) => occ.has(a))) continue;
    if (!setup && !mine.has(v)) continue;
    out.push(v);
  }
  return out;
}

/**
 * Where a settlement may go. Never next to an uncovered cloud — with one exception: during the opening placement, a
 * player for whom the ring has no legal corner left (only possible at big tables) may settle at the cloud's edge, so
 * the setup can never get stuck. Settling there lifts the adjacent clouds.
 */
export function legalSettlementVertices(s: GameState, pid: string): string[] {
  const strict = settlementSpots(s, pid, true);
  return strict.length === 0 && s.step === 'setupSettlement' ? settlementSpots(s, pid, false) : strict;
}

const touchesFog = (s: GameState, b: ReturnType<typeof getBoard>, ...verts: string[]) => verts.some((v) => b.vertices.get(v)!.hexes.some((h) => !isIslandRevealed(s, b.tiles.get(h)!.island)));

export function legalRoadEdges(s: GameState, pid: string): string[] {
  const p = getPlayer(s, pid), b = getBoard(s.map), occ = occupancy(s);
  if (p.roads.length >= LIMITS.roads) return [];
  const setup = s.step === 'setupRoad';
  const taken = allRoads(s), mine = new Set(p.roads);
  const out: string[] = [], calm: string[] = [];
  for (const [e, info] of b.edges) {
    if (taken.has(e)) continue;
    if (!b.bridge.has(e) && !info.hexes.some((h) => isBuildable(s, b.tiles.get(h)))) continue;
    if (setup) { if (info.a === s.setup.lastSettlement || info.b === s.setup.lastSettlement) { out.push(e); if (!touchesFog(s, b, info.a, info.b)) calm.push(e); } continue; }
    const ok = [info.a, info.b].some((v) => {
      const o = occ.get(v);
      if (o) return o.pid === pid;
      return b.vertices.get(v)!.edges.some((x) => mine.has(x));
    });
    if (ok) out.push(e);
  }
  // Opening placement: roads must not lift any cloud (exploring starts with the real game) — unless no other road exists
  if (setup) return calm.length ? calm : out;
  return out;
}

export const legalCityVertices = (s: GameState, pid: string): string[] =>
  getPlayer(s, pid).cities.length >= LIMITS.cities ? [] : getPlayer(s, pid).settlements.slice();

/** Best bank ratio per resource for a player (4, 3 with generic port, 2 with matching port). */
export function tradeRatios(s: GameState, pid: string): Record<Resource, number> {
  const ratio: Record<Resource, number> = { wood: 4, brick: 4, sheep: 4, wheat: 4, ore: 4 };
  const occ = occupancy(s);
  for (const port of s.map.ports) {
    if (!isIslandRevealed(s, port.island)) continue;
    if (!edgeEnds(port.edge).some((v) => occ.get(v)?.pid === pid)) continue;
    if (port.type === 'generic') for (const r of RESOURCES) ratio[r] = Math.min(ratio[r], 3);
    else ratio[port.type] = 2;
  }
  return ratio;
}

/**
 * Checks a bank exchange of any cards for any cards. Each resource you give is worth (count ÷ its rate) cards from the
 * bank — so with a 2:1 port, 4 wood buys 2 cards of your choice, and a mix such as 2 wood + 4 brick buys 2 cards.
 */
export function bankTradeCheck(give: ResourceHand, get: ResourceHand, ratios: Record<Resource, number>, bank: ResourceHand, hand?: ResourceHand): { ok: boolean; units: number; reason?: string } {
  if (!handTotal(give)) return { ok: false, units: 0, reason: 'Choose the cards you want to give' };
  let units = 0;
  for (const r of RESOURCES) {
    if (give[r] % ratios[r] !== 0) return { ok: false, units: 0, reason: `Give ${ratios[r]} ${r} for each card you want (${ratios[r]}:1)` };
    units += give[r] / ratios[r];
  }
  if (RESOURCES.some((r) => give[r] > 0 && get[r] > 0)) return { ok: false, units, reason: 'You cannot take the same resource you are giving' };
  if (handTotal(get) !== units) return { ok: false, units, reason: `This is worth ${units} card${units === 1 ? '' : 's'} from the bank — choose ${units}` };
  if (RESOURCES.some((r) => get[r] > bank[r])) return { ok: false, units, reason: 'The bank does not have those cards' };
  if (hand && !covers(hand, give)) return { ok: false, units, reason: 'Not enough resources' };
  return { ok: true, units };
}

export function longestRoadLength(s: GameState, pid: string, occ = occupancy(s)): number {
  const p = getPlayer(s, pid);
  const byV = new Map<string, string[]>();
  for (const e of p.roads) for (const v of edgeEnds(e)) { const l = byV.get(v) ?? []; l.push(e); byV.set(v, l); }
  const used = new Set<string>();
  let best = 0;
  const dfs = (v: string, len: number) => {
    best = Math.max(best, len);
    const o = occ.get(v);
    if (len > 0 && o && o.pid !== pid) return; // opponent building interrupts the road
    for (const e of byV.get(v) ?? []) {
      if (used.has(e)) continue;
      used.add(e);
      const [a, c] = edgeEnds(e);
      dfs(a === v ? c : a, len + 1);
      used.delete(e);
    }
  };
  for (const v of byV.keys()) dfs(v, 0);
  return best;
}

export function publicPoints(s: GameState, p: PlayerState): number {
  return p.settlements.length + 2 * p.cities.length +
    (s.longestRoad.holder === p.id ? 2 : 0) + (s.largestArmy.holder === p.id ? 2 : 0);
}
export const hiddenPoints = (p: PlayerState) => p.devCards.filter((c) => c.type === 'victoryPoint').length;
export const totalPoints = (s: GameState, p: PlayerState) => publicPoints(s, p) + hiddenPoints(p);

// ------------------------------------------------------------------ internals

const bump = (h: ResourceHand, r: Resource, n = 1) => { h[r] += n; };

function pay(s: GameState, p: PlayerState, cost: Partial<ResourceHand>) {
  if (!covers(p.resources, cost)) fail('Not enough resources');
  subHand(p.resources, cost); addHand(s.bank, cost);
}
function revealIslands(s: GameState, pid: string, verts: string[], ev: GameEvent[]) {
  const b = getBoard(s.map);
  const ids = new Set<string>();
  for (const v of verts) for (const h of b.vertices.get(v)!.hexes) {
    const t = b.tiles.get(h)!;
    if (!isIslandRevealed(s, t.island)) ids.add(t.island);
  }
  for (const id of ids) {
    s.revealed.push(id);
    const tiles = s.map.tiles.filter((t) => t.island === id);
    let bonus: Resource | null = null;
    const res = tiles[0] ? TERRAIN_RESOURCE[tiles[0].terrain] : null;
    if (s.config.discoveryBonus && res && s.bank[res] > 0) { s.bank[res]--; getPlayer(s, pid).resources[res]++; bonus = res; }
    ev.push({ type: 'islandRevealed', island: id, by: pid, tiles, ports: s.map.ports.filter((x) => x.island === id), bonus });
  }
}
function placeRoad(s: GameState, p: PlayerState, edge: string, ev: GameEvent[]) {
  p.roads.push(edge);
  ev.push({ type: 'buildRoad', player: p.id, edge });
  revealIslands(s, p.id, edgeEnds(edge), ev);
}
function produce(s: GameState, sum: number, ev: GameEvent[]) {
  const b = getBoard(s.map), occ = occupancy(s);
  const want: Record<Resource, Record<string, number>> = { wood: {}, brick: {}, sheep: {}, wheat: {}, ore: {} };
  const srcAll: Array<{ hex: string; vertex: string; player: string; resource: Resource; n: number }> = [];
  for (const t of s.map.tiles) {
    const res = TERRAIN_RESOURCE[t.terrain];
    if (!res || t.number !== sum || !isIslandRevealed(s, t.island) || `${t.q},${t.r}` === s.robber) continue;
    for (const v of hexCorners(`${t.q},${t.r}`)) {
      const o = occ.get(v);
      if (o) { const n = o.type === 'city' ? 2 : 1; want[res][o.pid] = (want[res][o.pid] ?? 0) + n; srcAll.push({ hex: `${t.q},${t.r}`, vertex: v, player: o.pid, resource: res, n }); }
    }
  }
  void b;
  const gains: Record<string, ResourceHand> = {};
  const shortage: Resource[] = [];
  for (const r of RESOURCES) {
    const entries = Object.entries(want[r]);
    const total = entries.reduce((a, [, n]) => a + n, 0);
    if (!total) continue;
    let grant: Array<[string, number]>;
    if (total <= s.bank[r]) grant = entries;
    else if (entries.length === 1) grant = [[entries[0]![0], s.bank[r]]];
    else { grant = []; shortage.push(r); }
    for (const [pid, n] of grant) {
      if (n <= 0) continue;
      getPlayer(s, pid).resources[r] += n; s.bank[r] -= n;
      (gains[pid] ??= emptyHand())[r] += n;
    }
  }
  const sources = srcAll.filter((x) => (gains[x.player]?.[x.resource] ?? 0) > 0);
  ev.push({ type: 'produce', sum, gains, shortage, sources });
}
function robberCandidates(s: GameState, pid: string, hex: HexKey): string[] {
  const occ = occupancy(s);
  const set = new Set<string>();
  for (const v of hexCorners(hex)) { const o = occ.get(v); if (o && o.pid !== pid) set.add(o.pid); }
  return [...set];
}
function moveRobberTo(s: GameState, p: PlayerState, hex: HexKey, victim: string | undefined, rand: Rand, ev: GameEvent[]) {
  const t = getBoard(s.map).tiles.get(hex);
  if (!isRevealedLand(s, t)) fail('The robber must stay on revealed land');
  if (hex === s.robber) fail('The robber must move to a different hex');
  const cands = robberCandidates(s, p.id, hex);
  let v = victim;
  if (cands.length > 1 && !v) fail('Choose a player to steal from');
  if (cands.length === 1) v = cands[0];
  if (v && !cands.includes(v)) fail('That player has no building on this hex');
  s.robber = hex;
  ev.push({ type: 'robber', player: p.id, hex });
  if (!v) return;
  const victimP = getPlayer(s, v);
  const total = handTotal(victimP.resources);
  if (total === 0) { ev.push({ type: 'steal', thief: p.id, victim: v, none: true }); return; }
  let idx = Math.floor(rand() * total);
  let stolen: Resource = 'wood';
  for (const r of RESOURCES) { if (idx < victimP.resources[r]) { stolen = r; break; } idx -= victimP.resources[r]; }
  victimP.resources[stolen]--; p.resources[stolen]++;
  ev.push({ type: 'steal', thief: p.id, victim: v, _private: { to: [p.id, v], data: { resource: stolen } } });
}

function updateLongestRoad(s: GameState, ev: GameEvent[]) {
  const occ = occupancy(s);
  const lens = new Map(s.players.map((p) => [p.id, longestRoadLength(s, p.id, occ)] as const));
  const max = Math.max(0, ...lens.values());
  const prev = s.longestRoad.holder;
  let holder: string | null = null;
  if (max >= 5) {
    if (prev && lens.get(prev) === max) holder = prev;
    else { const top = [...lens].filter(([, l]) => l === max); holder = top.length === 1 ? top[0]![0] : null; }
  }
  s.longestRoad = { holder, length: holder ? max : 0 };
  if (holder !== prev) ev.push({ type: 'longestRoad', holder, previous: prev, length: s.longestRoad.length });
}

function checkWin(s: GameState, ev: GameEvent[]) {
  if (s.step === 'finished' || s.step === 'setupSettlement' || s.step === 'setupRoad') return;
  const p = getPlayer(s, s.current);
  if (totalPoints(s, p) >= s.config.victoryPoints) {
    s.winner = p.id; s.step = 'finished'; s.trade = null;
    ev.push({ type: 'gameOver', winner: p.id, scores: s.players.map((x) => ({ id: x.id, points: totalPoints(s, x), hidden: hiddenPoints(x) })) });
  }
}

function sumHands(a: ResourceHand, b: ResourceHand): ResourceHand { const o = emptyHand(); addHand(o, a); addHand(o, b); return o; }
/** The open trade, if `p` is allowed to respond to it. */
function openTrade(s: GameState, p: PlayerState, id: unknown) {
  const t = s.trade;
  if (!t || t.id !== id) return fail('That trade is no longer open');
  if (t!.from === p.id) return fail('Use cancel to withdraw your own trade');
  if (t!.to && !t!.to.includes(p.id)) return fail('This trade is not offered to you');
  return t!;
}
const requireTurn = (s: GameState, p: PlayerState) => { if (s.current !== p.id) fail('Not your turn'); };
const requireStep = (s: GameState, ...steps: GameState['step'][]) => { if (!steps.includes(s.step)) fail(`Not allowed right now (${s.step})`); };

// ------------------------------------------------------------------ action handlers

function playableCard(s: GameState, p: PlayerState, type: DevCardType) {
  requireTurn(s, p); requireStep(s, 'roll', 'main');
  if (s.devPlayedThisTurn) fail('Only one development card per turn');
  const i = p.devCards.findIndex((c) => c.type === type && c.boughtTurn < s.turnNumber);
  if (i < 0) fail('You have no playable card of that type (cards cannot be played the turn they are bought)');
  p.devCards.splice(i, 1);
  (s.devPlayed ??= []).push(type); // played cards leave the game: they are never returned to the bank
  s.devPlayedThisTurn = true;
}

function handle(s: GameState, p: PlayerState, a: Action, rand: Rand, ev: GameEvent[]) {
  switch (a.type) {
    case 'setupSettlement': {
      requireTurn(s, p); requireStep(s, 'setupSettlement');
      if (typeof a.vertex !== 'string' || !legalSettlementVertices(s, p.id).includes(a.vertex)) fail('Invalid settlement location');
      p.settlements.push(a.vertex);
      s.setup.lastSettlement = a.vertex;
      ev.push({ type: 'buildSettlement', player: p.id, vertex: a.vertex });
      revealIslands(s, p.id, [a.vertex], ev);
      if (s.setup.index >= s.order.length) { // second round pays out
        const b = getBoard(s.map);
        const gains = emptyHand();
        for (const h of b.vertices.get(a.vertex)!.hexes) {
          const res = TERRAIN_RESOURCE[b.tiles.get(h)!.terrain];
          if (res && isRevealedLand(s, b.tiles.get(h)) && s.bank[res] > 0) { s.bank[res]--; p.resources[res]++; bump(gains, res); }
        }
        const sources = b.vertices.get(a.vertex)!.hexes.flatMap((h) => { const res = TERRAIN_RESOURCE[b.tiles.get(h)!.terrain]; return res && isRevealedLand(s, b.tiles.get(h)) && gains[res] > 0 ? [{ hex: h, vertex: a.vertex, player: p.id, resource: res, n: 1 }] : []; });
        ev.push({ type: 'produce', sum: 0, gains: { [p.id]: gains }, shortage: [], sources });
      }
      s.step = 'setupRoad';
      return;
    }
    case 'setupRoad': {
      requireTurn(s, p); requireStep(s, 'setupRoad');
      if (typeof a.edge !== 'string' || !legalRoadEdges(s, p.id).includes(a.edge)) fail('Invalid road location');
      placeRoad(s, p, a.edge, ev);
      s.setup.index++; s.setup.lastSettlement = null;
      if (s.setup.index < s.setup.seq.length) { s.current = s.setup.seq[s.setup.index]!; s.step = 'setupSettlement'; }
      else { s.current = s.order[0]!; s.step = 'roll'; s.turnNumber = 1; ev.push({ type: 'setupDone' }); }
      return;
    }
    case 'roll': {
      requireTurn(s, p); requireStep(s, 'roll');
      let d1: number, d2: number;
      if (s.config.balancedDice) {
        if (!s.diceBag?.length) s.diceBag = shuffle(Array.from({ length: 36 }, (_, i) => i), rand);
        const c = s.diceBag.pop()!; d1 = Math.floor(c / 6) + 1; d2 = (c % 6) + 1;
      } else { d1 = Math.floor(rand() * 6) + 1; d2 = Math.floor(rand() * 6) + 1; }
      s.dice = [d1, d2];
      ev.push({ type: 'roll', player: p.id, dice: [d1, d2], sum: d1 + d2 });
      if (d1 + d2 === 7) {
        s.discard = {};
        for (const q of s.players) { const t = handTotal(q.resources); if (t > s.config.discardLimit) s.discard[q.id] = Math.floor(t / 2); }
        s.step = Object.keys(s.discard).length ? 'discard' : 'robber';
        if (s.step === 'discard') ev.push({ type: 'mustDiscard', players: { ...s.discard } });
      } else { produce(s, d1 + d2, ev); s.step = 'main'; }
      return;
    }
    case 'discard': {
      requireStep(s, 'discard');
      const need = s.discard[p.id];
      if (!need) fail('You do not need to discard');
      const h = cleanHand(a.resources);
      if (handTotal(h) !== need) fail(`You must discard exactly ${need} cards`);
      pay(s, p, h);
      delete s.discard[p.id];
      ev.push({ type: 'discard', player: p.id, count: need, _private: { to: [p.id], data: { resources: h } } });
      if (!Object.keys(s.discard).length) s.step = 'robber';
      return;
    }
    case 'moveRobber': {
      requireTurn(s, p); requireStep(s, 'robber');
      moveRobberTo(s, p, a.hex, a.victim, rand, ev);
      s.step = 'main';
      return;
    }
    case 'buildRoad': {
      requireTurn(s, p); requireStep(s, 'main', 'roadBuilding');
      if (typeof a.edge !== 'string' || !legalRoadEdges(s, p.id).includes(a.edge)) fail('Invalid road location');
      if (s.step === 'roadBuilding') {
        placeRoad(s, p, a.edge, ev);
        s.freeRoads--;
        if (s.freeRoads <= 0 || legalRoadEdges(s, p.id).length === 0) { s.freeRoads = 0; s.step = 'main'; }
      } else { pay(s, p, COSTS.road); placeRoad(s, p, a.edge, ev); }
      return;
    }
    case 'buildSettlement': {
      requireTurn(s, p); requireStep(s, 'main');
      if (typeof a.vertex !== 'string' || !legalSettlementVertices(s, p.id).includes(a.vertex)) fail('Invalid settlement location');
      pay(s, p, COSTS.settlement);
      p.settlements.push(a.vertex);
      ev.push({ type: 'buildSettlement', player: p.id, vertex: a.vertex });
      revealIslands(s, p.id, [a.vertex], ev);
      return;
    }
    case 'buildCity': {
      requireTurn(s, p); requireStep(s, 'main');
      if (typeof a.vertex !== 'string' || !legalCityVertices(s, p.id).includes(a.vertex)) fail('Invalid city location');
      pay(s, p, COSTS.city);
      p.settlements = p.settlements.filter((v) => v !== a.vertex);
      p.cities.push(a.vertex);
      ev.push({ type: 'buildCity', player: p.id, vertex: a.vertex });
      return;
    }
    case 'buyDevCard': {
      requireTurn(s, p); requireStep(s, 'main');
      if (!s.devDeck.length) fail('The development deck is empty');
      pay(s, p, COSTS.dev);
      const type = s.devDeck.pop()!;
      p.devCards.push({ type, boughtTurn: s.turnNumber });
      ev.push({ type: 'buyDevCard', player: p.id, remaining: s.devDeck.length, _private: { to: [p.id], data: { card: type } } });
      return;
    }
    case 'playKnight': {
      playableCard(s, p, 'knight');
      moveRobberTo(s, p, a.hex, a.victim, rand, ev);
      p.playedKnights++;
      ev.push({ type: 'playKnight', player: p.id, knights: p.playedKnights });
      if (p.playedKnights >= 3 && (!s.largestArmy.holder || p.playedKnights > getPlayer(s, s.largestArmy.holder).playedKnights) && s.largestArmy.holder !== p.id) {
        const prev = s.largestArmy.holder;
        s.largestArmy.holder = p.id;
        ev.push({ type: 'largestArmy', holder: p.id, previous: prev });
      }
      return;
    }
    case 'playRoadBuilding': {
      playableCard(s, p, 'roadBuilding');
      s.step = 'roadBuilding';
      s.freeRoads = Math.min(2, LIMITS.roads - p.roads.length);
      ev.push({ type: 'playRoadBuilding', player: p.id });
      if (s.freeRoads <= 0 || legalRoadEdges(s, p.id).length === 0) { s.freeRoads = 0; s.step = 'main'; }
      return;
    }
    case 'finishRoadBuilding': {
      requireTurn(s, p); requireStep(s, 'roadBuilding');
      s.freeRoads = 0; s.step = 'main';
      return;
    }
    case 'playYearOfPlenty': {
      if (!Array.isArray(a.resources) || a.resources.length !== 2 || !a.resources.every(isResource)) fail('Pick two resources');
      const need = emptyHand(); a.resources.forEach((r) => need[r]++);
      if (!covers(s.bank, need)) fail('The bank does not have those resources');
      playableCard(s, p, 'yearOfPlenty');
      subHand(s.bank, need); addHand(p.resources, need);
      ev.push({ type: 'playYearOfPlenty', player: p.id, resources: need });
      return;
    }
    case 'playMonopoly': {
      if (!isResource(a.resource)) fail('Pick a resource');
      playableCard(s, p, 'monopoly');
      let total = 0;
      for (const q of s.players) if (q.id !== p.id) { total += q.resources[a.resource]; q.resources[a.resource] = 0; }
      p.resources[a.resource] += total;
      ev.push({ type: 'playMonopoly', player: p.id, resource: a.resource, amount: total });
      return;
    }
    case 'bankTrade': {
      requireTurn(s, p); requireStep(s, 'main');
      const ratios = tradeRatios(s, p.id);
      let give: ResourceHand, get: ResourceHand;
      if (typeof a.give === 'string') { // one resource for another
        if (!isResource(a.give) || !isResource(a.get) || a.give === a.get) fail('Invalid bank trade');
        const times = a.times ?? 1;
        if (!Number.isInteger(times) || times < 1 || times > 20) fail('Invalid amount');
        give = emptyHand(); get = emptyHand(); give[a.give as Resource] = ratios[a.give as Resource] * times; get[a.get as Resource] = times;
      } else { give = cleanHand(a.give); get = cleanHand(a.get as Partial<ResourceHand>); }
      const chk = bankTradeCheck(give, get, ratios, s.bank, p.resources);
      if (!chk.ok) fail(chk.reason ?? 'Invalid bank trade');
      subHand(p.resources, give); addHand(s.bank, give); subHand(s.bank, get); addHand(p.resources, get);
      ev.push({ type: 'bankTrade', player: p.id, give, get });
      return;
    }
    case 'offerTrade': {
      requireTurn(s, p); requireStep(s, 'main');
      if (!s.config.playerTrading) fail('Trading between players is turned off in this game');
      const give = cleanHand(a.give), get = cleanHand(a.get);
      const getAny = a.getAny ?? 0;
      if (!Number.isInteger(getAny) || getAny < 0 || getAny > 20) fail('Invalid amount');
      if (!handTotal(give) || !(handTotal(get) + getAny)) fail('A trade needs cards on both sides');
      if (RESOURCES.some((r) => give[r] > 0 && get[r] > 0)) fail('You cannot trade a resource for the same resource');
      if (!covers(p.resources, give)) fail('You do not have those resources');
      let to: string[] | null = null;
      if (a.to !== undefined && a.to !== null) {
        if (!Array.isArray(a.to) || !a.to.length || a.to.some((id) => typeof id !== 'string' || id === p.id || !s.players.some((x) => x.id === id))) fail('Invalid trade partners');
        to = [...new Set(a.to)];
      }
      s.trade = { id: `t${s.nextId++}`, from: p.id, to, give, get, getAny, rejectedBy: [], accepted: [], counters: [] };
      ev.push({ type: 'offerTrade', trade: s.trade });
      return;
    }
    case 'acceptTrade': {
      requireStep(s, 'main');
      const tr = openTrade(s, p, a.tradeId);
      const pick = cleanHand(a.pick);
      if (tr.getAny > 0) {
        if (handTotal(pick) !== tr.getAny) fail(`Choose ${tr.getAny} card${tr.getAny === 1 ? '' : 's'} to give`);
        if (RESOURCES.some((r) => pick[r] > 0 && tr.give[r] > 0)) fail('You cannot give back a resource that is being offered');
      } else if (handTotal(pick)) fail('No extra cards were asked for');
      if (!covers(p.resources, sumHands(tr.get, pick))) fail('You do not have those resources');
      tr.rejectedBy = tr.rejectedBy.filter((x) => x !== p.id); tr.counters = tr.counters.filter((c) => c.from !== p.id);
      tr.accepted = [...tr.accepted.filter((x) => x.id !== p.id), { id: p.id, pick }];
      ev.push({ type: 'tradeAccepted', player: p.id, tradeId: tr.id });
      return;
    }
    case 'rejectTrade': {
      requireStep(s, 'main');
      const tr = openTrade(s, p, a.tradeId);
      tr.accepted = tr.accepted.filter((x) => x.id !== p.id); tr.counters = tr.counters.filter((c) => c.from !== p.id);
      if (!tr.rejectedBy.includes(p.id)) tr.rejectedBy.push(p.id);
      ev.push({ type: 'rejectTrade', player: p.id, tradeId: tr.id });
      const audience = tr.to ?? s.order.filter((id) => id !== tr.from);
      if (audience.every((id) => tr.rejectedBy.includes(id))) { s.trade = null; ev.push({ type: 'tradeClosed', reason: 'rejected' }); }
      return;
    }
    case 'counterTrade': {
      requireStep(s, 'main');
      const tr = openTrade(s, p, a.tradeId);
      const give = cleanHand(a.give), get = cleanHand(a.get);
      if (!handTotal(give) || !handTotal(get)) fail('A counter-offer needs cards on both sides');
      if (RESOURCES.some((r) => give[r] > 0 && get[r] > 0)) fail('You cannot trade a resource for the same resource');
      if (!covers(p.resources, give)) fail('You do not have those resources');
      tr.rejectedBy = tr.rejectedBy.filter((x) => x !== p.id); tr.accepted = tr.accepted.filter((x) => x.id !== p.id);
      tr.counters = [...tr.counters.filter((c) => c.from !== p.id), { from: p.id, give, get }];
      ev.push({ type: 'tradeCountered', player: p.id, tradeId: tr.id, give, get });
      return;
    }
    case 'confirmTrade': {
      requireTurn(s, p); requireStep(s, 'main');
      const tr = s.trade;
      if (!tr || tr.id !== a.tradeId) fail('That trade is no longer open');
      const t0 = tr!;
      const who = t0.accepted.find((x) => x.id === a.with) ?? fail('That player has not accepted');
      const other = getPlayer(s, who.id);
      const theirs = sumHands(t0.get, who.pick);
      if (!covers(p.resources, t0.give) || !covers(other.resources, theirs)) fail('One side no longer has the resources');
      subHand(p.resources, t0.give); subHand(other.resources, theirs); addHand(other.resources, t0.give); addHand(p.resources, theirs);
      s.trade = null; // consumed exactly once
      ev.push({ type: 'trade', from: p.id, with: other.id, give: t0.give, get: theirs });
      return;
    }
    case 'acceptCounter': {
      requireTurn(s, p); requireStep(s, 'main');
      const tr = s.trade;
      if (!tr || tr.id !== a.tradeId) fail('That trade is no longer open');
      const t0 = tr!;
      const c = t0.counters.find((x) => x.from === a.from) ?? fail('No such counter-offer');
      const other = getPlayer(s, c.from);
      if (!covers(p.resources, c.get) || !covers(other.resources, c.give)) fail('One side no longer has the resources');
      subHand(p.resources, c.get); subHand(other.resources, c.give); addHand(other.resources, c.get); addHand(p.resources, c.give);
      s.trade = null;
      ev.push({ type: 'trade', from: p.id, with: other.id, give: c.get, get: c.give });
      return;
    }
    case 'cancelTrade': {
      requireTurn(s, p);
      if (!s.trade) fail('No open trade');
      s.trade = null;
      ev.push({ type: 'tradeClosed', reason: 'cancelled' });
      return;
    }
    case 'endTurn': {
      requireTurn(s, p); requireStep(s, 'main');
      s.trade = null; s.devPlayedThisTurn = false; s.dice = null; s.freeRoads = 0;
      const i = s.order.indexOf(s.current);
      s.current = s.order[(i + 1) % s.order.length]!;
      s.turnNumber++; s.step = 'roll';
      ev.push({ type: 'turn', player: s.current, turnNumber: s.turnNumber });
      return;
    }
    default:
      fail('Unknown action');
  }
}

/** Actions a non-active player may legally take. */
const OFF_TURN: ReadonlySet<Action['type']> = new Set(['discard', 'acceptTrade', 'rejectTrade', 'counterTrade']);

/**
 * The single entry point for all state changes. Pure: returns a new state or an error.
 * `rand` should be a cryptographically secure source in production.
 */
export function applyAction(state: GameState, playerId: string, action: Action, rand?: Rand): ActionResult {
  if (state.step === 'finished') return { ok: false, error: 'The game is over' };
  if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') return { ok: false, error: 'Malformed action' };
  const s = cloneState(state);
  const r = rand ?? holderRand(s);
  const ev: GameEvent[] = [];
  try {
    const p = getPlayer(s, playerId);
    if (s.current !== p.id && !OFF_TURN.has(action.type)) fail('Not your turn');
    handle(s, p, action, r, ev);
    updateLongestRoad(s, ev);
    checkWin(s, ev);
    s.version++;
    return { ok: true, state: s, events: ev };
  } catch (e) {
    if (e instanceof GameError) return { ok: false, error: e.message };
    throw e;
  }
}

/** Strip private event details for everyone but the listed players. */
export function redactEvent(ev: GameEvent, viewer: string): GameEvent {
  const { _private, ...pub } = ev;
  if (_private && _private.to.includes(viewer)) return { ...pub, ...(_private.data as object) } as GameEvent;
  return pub as GameEvent;
}
