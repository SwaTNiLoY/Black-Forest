import type { HexKey, IslandInfo, MapData, Port, PortType, Resource, TerrainType, Tile } from './types';
import { RESOURCES, RESOURCE_TERRAIN } from './types';
import { HEX_DIRS, cornerKey, edgeKey, hexDistance, hexKey, hexNeighbor, hexNeighbors, parseHex } from './geometry';
import { mulberry32, pick, shuffle } from './rng';
import type { Rand } from './types';

export interface MapPreset { mainTiles: number; deserts: number; fogSizes: number[]; ports: number }

/** Black Forest scales with player count (2-4 / 5-6 / 7-8). All values are tunable. */
export function presetFor(playerCount: number): MapPreset {
  if (playerCount <= 4) return { mainTiles: 19, deserts: 1, fogSizes: [4, 5], ports: 9 };
  if (playerCount <= 6) return { mainTiles: 30, deserts: 1, fogSizes: [4, 5, 6], ports: 11 };
  return { mainTiles: 42, deserts: 2, fogSizes: [5, 5, 6, 6], ports: 14 };
}

const TERRAIN_WEIGHTS: Array<[Resource, number]> = [['wood', 4], ['brick', 3], ['sheep', 4], ['wheat', 4], ['ore', 3]];
const BASE_TOKENS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];

function growBlob(start: HexKey, size: number, rnd: Rand, ok: (k: HexKey) => boolean): HexKey[] | null {
  const set = new Set<HexKey>([start]);
  const order = [start];
  while (set.size < size) {
    const cand = new Map<HexKey, number>();
    for (const k of set) for (const n of hexNeighbors(k)) if (!set.has(n) && ok(n)) cand.set(n, (cand.get(n) ?? 0) + 1);
    if (!cand.size) return null;
    const entries = [...cand].map(([k, c]) => [k, c * c] as const);
    let roll = rnd() * entries.reduce((a, [, w]) => a + w, 0);
    let chosen = entries[0]![0];
    for (const [k, w] of entries) { roll -= w; if (roll <= 0) { chosen = k; break; } }
    set.add(chosen); order.push(chosen);
  }
  return order;
}

function fillHoles(land: Set<HexKey>) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const k of [...land]) for (const n of hexNeighbors(k)) {
      if (!land.has(n) && hexNeighbors(n).every((x) => land.has(x))) { land.add(n); changed = true; }
    }
  }
}

function terrainBag(count: number, rnd: Rand): Resource[] {
  const total = TERRAIN_WEIGHTS.reduce((a, [, w]) => a + w, 0);
  const raw = TERRAIN_WEIGHTS.map(([r, w]) => ({ r, n: Math.floor((count * w) / total), frac: (count * w) / total - Math.floor((count * w) / total) }));
  let left = count - raw.reduce((a, x) => a + x.n, 0);
  for (const x of [...raw].sort((a, b) => b.frac - a.frac)) { if (left <= 0) break; x.n++; left--; }
  const bag: Resource[] = [];
  for (const x of raw) for (let i = 0; i < x.n; i++) bag.push(x.r);
  return shuffle(bag, rnd);
}

function tokenBag(k: number, rnd: Rand): number[] {
  const out: number[] = [];
  while (out.length + BASE_TOKENS.length <= k) out.push(...BASE_TOKENS);
  out.push(...shuffle(BASE_TOKENS.slice(), rnd).slice(0, k - out.length));
  return out;
}

/** Assign tokens so that no two red numbers (6/8) touch. */
function assignNumbers(tiles: Tile[], rnd: Rand) {
  const land = tiles.filter((t) => t.terrain !== 'desert');
  const keys = new Map(land.map((t) => [hexKey(t.q, t.r), t]));
  for (let attempt = 0; attempt < 400; attempt++) {
    const bag = shuffle(tokenBag(land.length, rnd), rnd);
    land.forEach((t, i) => (t.number = bag[i]!));
    const bad = land.some((t) => (t.number === 6 || t.number === 8) && hexNeighbors(hexKey(t.q, t.r)).some((n) => { const o = keys.get(n); return o && (o.number === 6 || o.number === 8); }));
    if (!bad) return;
  }
}

function coastalEdges(hexes: HexKey[], isLand: (k: HexKey) => boolean): string[] {
  const out: string[] = [];
  for (const h of hexes) for (let i = 0; i < 6; i++) {
    if (!isLand(hexNeighbor(h, i))) out.push(edgeKey(cornerKey(h, i), cornerKey(h, i + 1)));
  }
  return out;
}

function pickPorts(candidates: string[], count: number, blockedVertices: Set<string>, rnd: Rand): string[] {
  let best: string[] = [];
  for (let attempt = 0; attempt < 60 && best.length < count; attempt++) {
    const used = new Set<string>(blockedVertices);
    const chosen: string[] = [];
    for (const e of shuffle(candidates.slice(), rnd)) {
      const [a, b] = e.split('|') as [string, string];
      if (used.has(a) || used.has(b)) continue;
      chosen.push(e); used.add(a); used.add(b);
      if (chosen.length === count) break;
    }
    if (chosen.length > best.length) best = chosen;
  }
  return best;
}

function tryGenerate(playerCount: number, rnd: Rand): MapData | null {
  const preset = presetFor(playerCount);
  // ---- main island
  const mainOrder = growBlob('0,0', preset.mainTiles, rnd, () => true)!;
  const mainSet = new Set(mainOrder);
  fillHoles(mainSet);
  const mainKeys = [...mainSet];
  const resBag = terrainBag(mainKeys.length - preset.deserts, rnd);
  const deserts = new Set(shuffle(mainKeys.slice(), rnd).slice(0, preset.deserts));
  const tiles: Tile[] = [];
  const mainTiles: Tile[] = mainKeys.map((k) => {
    const { q, r } = parseHex(k);
    const t: Tile = { q, r, terrain: deserts.has(k) ? 'desert' : RESOURCE_TERRAIN[resBag.pop()!], number: null, island: 'main' };
    return t;
  });
  assignNumbers(mainTiles, rnd);
  tiles.push(...mainTiles);

  // ---- fog islands, each reachable by a 2-edge sea lane across one strait hex
  const land = new Set<HexKey>(mainSet);
  const forbidden = new Set<HexKey>();
  const anchors: HexKey[] = [];
  const islands: IslandInfo[] = [{ id: 'main', hidden: false, bridgeEdges: [], fogHexes: [] }];
  const ports: Port[] = [];
  const bridgeVertices = new Set<string>();
  const islandTileLists: Array<{ id: string; keys: HexKey[]; endVertex: string }> = [];

  for (let n = 0; n < preset.fogSizes.length; n++) {
    const id = `i${n + 1}`;
    let placed = false;
    for (let attempt = 0; attempt < 400 && !placed; attempt++) {
      const A = pick(mainKeys, rnd);
      if (anchors.some((a) => hexDistance(a, A) < (attempt < 200 ? 4 : 2))) continue;
      const j = Math.floor(rnd() * 6);
      const S = hexNeighbor(A, j), F = hexNeighbor(S, j);
      if (land.has(S) || land.has(F) || forbidden.has(S) || forbidden.has(F)) continue;
      const sNeighbors = hexNeighbors(S).filter((x) => x !== A && x !== F);
      if (sNeighbors.some((x) => land.has(x))) continue;
      const blockSet = new Set(sNeighbors);
      const blob = growBlob(F, preset.fogSizes[n]!, rnd, (k) =>
        k !== S && !blockSet.has(k) && !forbidden.has(k) && !land.has(k) && hexNeighbors(k).every((x) => !land.has(x) || false));
      if (!blob) continue;
      // island must not touch the strait neighbours or existing land
      if (blob.some((k) => blockSet.has(k) || hexNeighbors(k).some((x) => land.has(x)))) continue;
      // ---- sea lane: S's boundary from the A-side corner to the F-side corner
      const c = (i: number) => cornerKey(S, i);
      const opt1 = [edgeKey(c(j + 4), c(j + 5)), edgeKey(c(j + 5), c(j + 6))];
      const opt2 = [edgeKey(c(j + 3), c(j + 2)), edgeKey(c(j + 2), c(j + 1))];
      const lane = rnd() < 0.5 ? opt1 : opt2;
      const endVertex = lane === opt1 ? c(j) : c(j + 1);
      // terrain & numbers
      const bag = terrainBag(blob.length, rnd);
      const isl: Tile[] = blob.map((k) => { const { q, r } = parseHex(k); return { q, r, terrain: RESOURCE_TERRAIN[bag.pop()!], number: null, island: id }; });
      assignNumbers(isl, rnd);
      tiles.push(...isl);
      const { q: sq, r: sr } = parseHex(S);
      tiles.push({ q: sq, r: sr, terrain: 'sea', number: null, island: 'strait' });
      blob.forEach((k) => land.add(k));
      forbidden.add(S); sNeighbors.forEach((x) => forbidden.add(x));
      anchors.push(A);
      lane.forEach((e) => e.split('|').forEach((v) => bridgeVertices.add(v)));
      // cloud cover = island + a decoy ring of neighbouring sea (indistinguishable to clients)
      const fog = new Set<HexKey>(blob);
      for (const k of blob) for (const nb of hexNeighbors(k)) if (!mainSet.has(nb)) fog.add(nb);
      islands.push({ id, hidden: true, bridgeEdges: lane, fogHexes: [...fog] });
      islandTileLists.push({ id, keys: blob, endVertex });
      placed = true;
    }
    if (!placed) return null;
  }

  // ---- ports
  const isLand = (k: HexKey) => land.has(k);
  const mainCoast = coastalEdges(mainKeys, isLand);
  const portEdges = pickPorts(mainCoast, preset.ports, bridgeVertices, rnd);
  const genericCount = Math.round((portEdges.length * 4) / 9);
  const types: PortType[] = [];
  for (let i = 0; i < genericCount; i++) types.push('generic');
  const specific: Resource[] = [];
  while (types.length + specific.length < portEdges.length) specific.push(...shuffle(RESOURCES.slice(), rnd));
  types.push(...specific.slice(0, portEdges.length - types.length));
  shuffle(types, rnd);
  portEdges.forEach((e, i) => ports.push({ id: `p${i + 1}`, edge: e, type: types[i]!, island: 'main' }));
  for (const il of islandTileLists) {
    const cand = coastalEdges(il.keys, isLand).filter((e) => !e.split('|').includes(il.endVertex));
    const e = pickPorts(cand, 1, new Set(), rnd)[0];
    if (e) ports.push({ id: `p${ports.length + 1}`, edge: e, type: pick(RESOURCES, rnd), island: il.id });
  }

  const desert = mainTiles.find((t) => t.terrain === 'desert')!;
  return { tiles, islands, ports, startRobber: hexKey(desert.q, desert.r) };
}

/** Deterministic for a given (playerCount, seed). */
export function generateMap(playerCount: number, seed: number): MapData {
  const rnd = mulberry32(seed);
  for (let i = 0; i < 200; i++) {
    const m = tryGenerate(playerCount, rnd);
    if (m) return m;
  }
  throw new Error('Map generation failed');
}
export { HEX_DIRS };
