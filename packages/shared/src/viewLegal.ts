import { edgeEnds, hexCorners, hexKey, hexEdgeKey } from './geometry';
import type { GameView } from './view';
import { LIMITS } from './engine';
import { RESOURCES, type Resource } from './types';

/** Placement helpers that work from the fog-filtered GameView only (used by the client for highlights). */
interface Geo { landVerts: Set<string>; usable: Set<string>; vEdges: Map<string, string[]> }
const cache = new WeakMap<object, Geo>();

function geo(view: GameView): Geo {
  const key = view.tiles;
  const hit = cache.get(key);
  if (hit && cache.get(view.lanes as object) === hit) return hit;
  const landVerts = new Set<string>(), usable = new Set<string>();
  for (const t of view.tiles) {
    if (t.terrain === 'desert') continue; // the desert island is not buildable
    const k = hexKey(t.q, t.r);
    hexCorners(k).forEach((c) => landVerts.add(c));
    for (let i = 0; i < 6; i++) usable.add(hexEdgeKey(k, i));
  }
  for (const l of view.lanes) usable.add(l);
  const vEdges = new Map<string, string[]>();
  for (const e of usable) for (const v of edgeEnds(e)) { const a = vEdges.get(v) ?? []; a.push(e); vEdges.set(v, a); }
  const g = { landVerts, usable, vEdges };
  cache.set(key, g); cache.set(view.lanes as object, g);
  return g;
}

export function viewOccupancy(view: GameView) {
  const m = new Map<string, { pid: string; type: 'settlement' | 'city' }>();
  for (const p of view.players) {
    p.settlements.forEach((v) => m.set(v, { pid: p.id, type: 'settlement' }));
    p.cities.forEach((v) => m.set(v, { pid: p.id, type: 'city' }));
  }
  return m;
}
const other = (e: string, v: string) => { const [a, b] = edgeEnds(e); return a === v ? b : a; };

export function viewLegalSettlements(view: GameView, pid = view.you): string[] {
  const strict = settlementSpots(view, pid, true);
  return strict.length === 0 && view.step === 'setupSettlement' ? settlementSpots(view, pid, false) : strict;
}
function settlementSpots(view: GameView, pid: string, strict: boolean): string[] {
  const me = view.players.find((p) => p.id === pid);
  if (!me || me.settlements.length >= LIMITS.settlements) return [];
  const g = geo(view), occ = viewOccupancy(view);
  const fogVerts = new Set(view.fog.flatMap((f) => f.hexes.flatMap((h) => hexCorners(h))));
  const setup = view.step === 'setupSettlement';
  const mine = new Set(me.roads.flatMap(edgeEnds));
  const out: string[] = [];
  for (const v of g.landVerts) {
    if (occ.has(v) || (strict && fogVerts.has(v))) continue;
    if ((g.vEdges.get(v) ?? []).some((e) => occ.has(other(e, v)))) continue;
    if (!setup && !mine.has(v)) continue;
    out.push(v);
  }
  return out;
}

export function viewLegalRoads(view: GameView, pid = view.you): string[] {
  const me = view.players.find((p) => p.id === pid);
  if (!me || me.roads.length >= LIMITS.roads) return [];
  const g = geo(view), occ = viewOccupancy(view);
  const taken = new Set(view.players.flatMap((p) => p.roads)), mine = new Set(me.roads);
  const out: string[] = [];
  if (view.step === 'setupRoad') {
    // the settlement just placed is the one of mine with no road yet
    const last = [...me.settlements, ...me.cities].find((v) => !(g.vEdges.get(v) ?? []).some((e) => mine.has(e)));
    for (const e of g.usable) if (!taken.has(e) && last && edgeEnds(e).includes(last)) out.push(e);
    // opening roads must not lift any cloud, unless there is no other choice
    const fogVerts = new Set(view.fog.flatMap((f) => f.hexes.flatMap((h) => hexCorners(h))));
    const calm = out.filter((e) => !edgeEnds(e).some((v) => fogVerts.has(v)));
    return calm.length ? calm : out;
  }
  for (const e of g.usable) {
    if (taken.has(e)) continue;
    const ok = edgeEnds(e).some((v) => {
      const o = occ.get(v);
      if (o) return o.pid === pid;
      return (g.vEdges.get(v) ?? []).some((x) => mine.has(x));
    });
    if (ok) out.push(e);
  }
  return out;
}

export const viewLegalCities = (view: GameView, pid = view.you): string[] => {
  const me = view.players.find((p) => p.id === pid);
  return !me || me.cities.length >= LIMITS.cities ? [] : me.settlements.slice();
};

export function viewTradeRatios(view: GameView, pid = view.you): Record<Resource, number> {
  const ratio = { wood: 4, brick: 4, sheep: 4, wheat: 4, ore: 4 } as Record<Resource, number>;
  const occ = viewOccupancy(view);
  for (const port of view.ports) {
    if (!edgeEnds(port.edge).some((v) => occ.get(v)?.pid === pid)) continue;
    if (port.type === 'generic') for (const r of RESOURCES) ratio[r] = Math.min(ratio[r], 3);
    else ratio[port.type] = 2;
  }
  return ratio;
}
