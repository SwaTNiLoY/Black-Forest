import { getBoard } from './board';
import { COSTS, getPlayer, isIslandRevealed, legalCityVertices, legalRoadEdges, legalSettlementVertices, occupancy, tradeRatios } from './engine';
import { edgeEnds, hexCorners } from './geometry';
import { covers, handTotal } from './hands';
import { RESOURCES, TERRAIN_RESOURCE, type Action, type GameState, type Rand, type Resource, type ResourceHand } from './types';

const pips = (n: number | null) => (n ? 6 - Math.abs(7 - n) : 0);
const pickOf = <T,>(a: T[], r: Rand): T => a[Math.floor(r() * a.length)]!;

function vertexValue(s: GameState, v: string): number {
  const b = getBoard(s.map);
  let sum = 0; const seen = new Set<Resource>();
  for (const h of b.vertices.get(v)!.hexes) {
    const t = b.tiles.get(h)!; const res = TERRAIN_RESOURCE[t.terrain];
    if (res && isIslandRevealed(s, t.island)) { sum += pips(t.number); seen.add(res); }
  }
  return sum + seen.size;
}

/** Simple heuristic bot (used for tests and optional bot seats). Returns the next action for `pid`, or null. */
export function chooseBotAction(s: GameState, pid: string, rand: Rand): Action | null {
  const p = getPlayer(s, pid);
  if (s.step === 'finished') return null;
  if (s.step === 'discard') {
    const need = s.discard[pid]; if (!need) return null;
    const h: Partial<ResourceHand> = {}; const left = { ...p.resources };
    for (let i = 0; i < need; i++) { const rs = RESOURCES.filter((r) => left[r] > 0); const r = pickOf(rs, rand); left[r]--; h[r] = (h[r] ?? 0) + 1; }
    return { type: 'discard', resources: h };
  }
  if (s.current !== pid) {
    const tr = s.trade;
    if (s.step === 'main' && tr && tr.from !== pid && (!tr.to || tr.to.includes(pid)) && !tr.rejectedBy.includes(pid) && !tr.accepted.some((a) => a.id === pid)) {
      const pick = autoPick(p.resources, tr.give, tr.getAny);
      const ok = pick && covers(p.resources, addHands(tr.get, pick));
      return ok && rand() < 0.5 ? { type: 'acceptTrade', tradeId: tr.id, ...(tr.getAny ? { pick } : {}) } : { type: 'rejectTrade', tradeId: tr.id };
    }
    return null;
  }
  switch (s.step) {
    case 'setupSettlement': {
      const vs = legalSettlementVertices(s, pid).sort((a, c) => vertexValue(s, c) - vertexValue(s, a));
      return { type: 'setupSettlement', vertex: vs[0]! };
    }
    case 'setupRoad': return { type: 'setupRoad', edge: pickOf(legalRoadEdges(s, pid), rand) };
    case 'roll': {
      const knight = p.devCards.find((c) => c.type === 'knight' && c.boughtTurn < s.turnNumber);
      if (knight && !s.devPlayedThisTurn && rand() < 0.3) return knightAction(s, pid, rand);
      return { type: 'roll' };
    }
    case 'robber': return knightAction(s, pid, rand, true);
    case 'roadBuilding': {
      const e = legalRoadEdges(s, pid);
      return e.length ? { type: 'buildRoad', edge: pickOf(e, rand) } : { type: 'finishRoadBuilding' };
    }
    case 'main': break;
    default: return null;
  }
  const r = p.resources;
  if (covers(r, COSTS.city) && legalCityVertices(s, pid).length) return { type: 'buildCity', vertex: legalCityVertices(s, pid)[0]! };
  const sv = legalSettlementVertices(s, pid);
  if (covers(r, COSTS.settlement) && sv.length) return { type: 'buildSettlement', vertex: sv.sort((a, c) => vertexValue(s, c) - vertexValue(s, a))[0]! };
  if (!s.devPlayedThisTurn) {
    const c = p.devCards.find((x) => x.boughtTurn < s.turnNumber && x.type !== 'victoryPoint');
    if (c?.type === 'knight') return knightAction(s, pid, rand);
    if (c?.type === 'yearOfPlenty') return { type: 'playYearOfPlenty', resources: ['ore', 'wheat'] };
    if (c?.type === 'monopoly') return { type: 'playMonopoly', resource: pickOf([...RESOURCES], rand) };
    if (c?.type === 'roadBuilding' && legalRoadEdges(s, pid).length) return { type: 'playRoadBuilding' };
  }
  if (covers(r, COSTS.dev) && s.devDeck.length && rand() < 0.7) return { type: 'buyDevCard' };
  // bank trade surplus toward the next goal (city, else settlement)
  const goal = p.settlements.length && p.cities.length < 4 ? COSTS.city : COSTS.settlement;
  const ratios = tradeRatios(s, pid);
  const missing = RESOURCES.find((x) => r[x] < ((goal as Partial<ResourceHand>)[x] ?? 0));
  const surplus = RESOURCES.find((x) => x !== missing && r[x] - ((goal as Partial<ResourceHand>)[x] ?? 0) >= ratios[x]);
  if (missing && surplus && s.bank[missing] > 0) return { type: 'bankTrade', give: surplus, get: missing };
  if (covers(r, COSTS.road) && p.roads.length < 15 && handTotal(r) > 2) {
    const edges = legalRoadEdges(s, pid);
    const b = getBoard(s.map);
    const explore = edges.filter((e) => edgeEnds(e).some((v) => b.vertices.get(v)!.hexes.some((h) => !isIslandRevealed(s, b.tiles.get(h)!.island))));
    if (edges.length) return { type: 'buildRoad', edge: pickOf(explore.length && rand() < 0.7 ? explore : edges, rand) };
  }
  return { type: 'endTurn' };
}

const addHands = (a: ResourceHand, b: ResourceHand): ResourceHand => { const o = { ...a }; for (const r of RESOURCES) o[r] += b[r]; return o; };
/** What a responder gives for the "?" cards: the resources they hold most of, never one the proposer is offering. */
export function autoPick(hand: ResourceHand, offered: ResourceHand, n: number): ResourceHand | null {
  const out: ResourceHand = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
  if (n <= 0) return out;
  const left = { ...hand };
  for (let i = 0; i < n; i++) {
    const r = RESOURCES.filter((x) => offered[x] === 0 && left[x] > 0).sort((a, b) => left[b] - left[a])[0];
    if (!r) return null;
    left[r]--; out[r]++;
  }
  return out;
}

function knightAction(s: GameState, pid: string, rand: Rand, forced = false): Action {
  const occ = occupancy(s); const b = getBoard(s.map);
  let best = ''; let bestScore = -Infinity;
  for (const t of s.map.tiles) {
    const k = `${t.q},${t.r}`;
    if (t.terrain === 'sea' || !isIslandRevealed(s, t.island) || k === s.robber) continue;
    let score = rand() * 0.1;
    for (const v of hexCorners(k)) { const o = occ.get(v); if (o) score += (o.pid === pid ? -3 : 1) * pips(t.number) * (o.type === 'city' ? 2 : 1); }
    if (score > bestScore) { bestScore = score; best = k; }
  }
  void b;
  const victims = [...new Set(hexCorners(best).map((v) => occ.get(v)).filter((o) => o && o.pid !== pid).map((o) => o!.pid))];
  const victim = victims.find((v) => handTotal(getPlayer(s, v).resources) > 0) ?? victims[0];
  return forced ? { type: 'moveRobber', hex: best, victim } : { type: 'playKnight', hex: best, victim };
}
export { edgeEnds };
