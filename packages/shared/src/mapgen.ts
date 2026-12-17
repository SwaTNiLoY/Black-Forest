import type { HexKey, IslandInfo, MapData, Port, Rand, Resource, TerrainType, Tile } from './types';
import { RESOURCE_TERRAIN } from './types';
import { hexEdgeKey, hexKey, hexNeighbors } from './geometry';
import { mulberry32, shuffle } from './rng';

/**
 * BLACK FOREST – at the start only the ring of forest (24 hexes), the desert island and the lake with its six 2:1 wood
 * ports are visible. Everything around it is fog: each fog hex hides land or sea (decided by the map seed on the
 * server) and is revealed when a road or settlement is built next to it.
 * Coordinates are axial (q, r), pointy-top, centre = desert at (0,0).
 */
export const FOREST_VISIBLE: ReadonlyArray<readonly [number, number, TerrainType, number | null]> = [
  [1, -3, 'forest', 8], [2, -3, 'forest', 12],
  [-1, -2, 'forest', 6], [0, -2, 'forest', 3], [1, -2, 'forest', 9], [2, -2, 'forest', 5], [3, -2, 'forest', 2],
  [-2, -1, 'forest', 4], [-1, -1, 'forest', 5], [2, -1, 'forest', 4], [3, -1, 'forest', 6],
  [-2, 0, 'forest', 8], [0, 0, 'desert', null], [2, 0, 'forest', 9],
  [-3, 1, 'forest', 10], [-2, 1, 'forest', 9], [1, 1, 'forest', 11], [2, 1, 'forest', 4],
  [-3, 2, 'forest', 5], [-2, 2, 'forest', 4], [-1, 2, 'forest', 10], [0, 2, 'forest', 5], [1, 2, 'forest', 10],
  [-2, 3, 'forest', 5], [-1, 3, 'forest', 9],
];
/** the six water hexes around the desert island; each holds a 2:1 wood port on the edge facing away from the centre */
export const FOREST_LAKE: ReadonlyArray<readonly [number, number, number]> = [
  [0, -1, 5], [1, -1, 0], [-1, 0, 4], [1, 0, 1], [-1, 1, 3], [0, 1, 2],
];
/**
 * Map sizes (hexes counted from the desert at the centre):
 *   2–4 players   the original board: 24 visible trees (two layers, corners hidden), fog out to 4  → 30 clouds
 *   5–6 players   a compact board: the full 3-layer hexagon of 30 trees, fog out to 4             → 24 clouds
 *   7–8 players   a big board: 54 visible trees (a third layer), fog out to 6                      → 66 clouds
 */
export const startRadiusFor = (playerCount: number) => (playerCount >= 7 ? 4 : 3);
/** do the six corner hexes of the radius-3 hexagon start visible (as trees)? the original 2–4 player board hides them */
const fullStartHexagon = (playerCount: number) => playerCount >= 5;
/** fog radius (hexes from the desert) */
export const fogRadiusFor = (playerCount: number) => (playerCount <= 6 ? 4 : 6);
/** generic 3:1 ports added next to the six wood 2:1 ports: none for 2–4, 3 for 5–6, 6 for 7–8 */
export const genericPortsFor = (playerCount: number) => (playerCount <= 4 ? 0 : playerCount <= 6 ? 3 : 6);

const BASE_TOKENS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
/**
 * What lies in the fog: almost all land, split evenly between the four resources the forest ring lacks
 * (brick, sheep, wheat, ore), plus a few empty sea hexes on the outer edge only.
 */
const HIDDEN_RESOURCES: Resource[] = ['brick', 'sheep', 'wheat', 'ore'];
const SEA_SHARE = 0.08;

function tokenBag(k: number, rnd: Rand): number[] {
  const out: number[] = [];
  while (out.length + BASE_TOKENS.length <= k) out.push(...BASE_TOKENS);
  out.push(...shuffle(BASE_TOKENS.slice(), rnd).slice(0, k - out.length));
  return out;
}

export function hexesWithin(radius: number): HexKey[] {
  const out: HexKey[] = [];
  for (let q = -radius; q <= radius; q++) for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) out.push(hexKey(q, r));
  return out;
}
const dist0 = (k: HexKey) => { const [q, r] = k.split(',').map(Number) as [number, number]; return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)); };

/**
 * Give number tokens to `group` (never a 7). The red numbers (6/8) are placed first, each on a tile that has no red
 * neighbour (also checked against `byKey`, i.e. the already-numbered ring); the other tokens fill the rest.
 */
function assignTokens(group: Tile[], byKey: Map<HexKey, Tile>, rnd: Rand) {
  const land = shuffle(group.filter((t) => t.terrain !== 'sea' && t.terrain !== 'desert'), rnd);
  const bag = tokenBag(land.length, rnd);
  const reds = shuffle(bag.filter((n) => n === 6 || n === 8), rnd), rest = shuffle(bag.filter((n) => n !== 6 && n !== 8), rnd);
  const red = (x?: Tile) => !!x && (x.number === 6 || x.number === 8);
  land.forEach((t) => (t.number = null));
  const free = new Set(land);
  for (const n of reds) {
    const spot = land.find((t) => free.has(t) && !hexNeighbors(hexKey(t.q, t.r)).some((k) => red(byKey.get(k))));
    if (!spot) { rest.push(n === 6 ? 5 : 9); continue; } // nowhere legal for a red number: use the next most likely number instead
    spot.number = n; free.delete(spot);
  }
  for (const t of land) if (free.has(t)) t.number = rest.pop() ?? 5;
}

/** Deterministic for a given (playerCount, seed); the starting board is the same for every seed. */
export function generateMap(playerCount: number, seed: number): MapData {
  const rnd = mulberry32(seed);
  const radius = fogRadiusFor(playerCount);
  const tiles: Tile[] = FOREST_VISIBLE.map(([q, r, terrain, number]) => ({ q, r, terrain, number, island: 'main' }));
  const known = new Set<HexKey>(tiles.map((t) => hexKey(t.q, t.r)));
  FOREST_LAKE.forEach(([q, r]) => known.add(hexKey(q, r)));
  const byKey = new Map<HexKey, Tile>(tiles.map((t) => [hexKey(t.q, t.r), t]));

  // bigger tables: more of the forest is visible from the start (a third layer of trees)
  const extra: Tile[] = (fullStartHexagon(playerCount) ? hexesWithin(startRadiusFor(playerCount)) : []).filter((k) => !known.has(k)).map((k) => {
    const [q, r] = k.split(',').map(Number) as [number, number];
    return { q, r, terrain: 'forest' as const, number: null, island: 'main' };
  });
  extra.forEach((t) => { known.add(hexKey(t.q, t.r)); byKey.set(hexKey(t.q, t.r), t); });
  assignTokens(extra, byKey, rnd);
  tiles.push(...extra);

  const hidden = hexesWithin(radius).filter((k) => !known.has(k));
  const outer = hidden.filter((k) => dist0(k) === radius);
  const seaKeys = new Set(shuffle(outer.slice(), rnd).slice(0, Math.min(outer.length, Math.round(hidden.length * SEA_SHARE))));
  const landCount = hidden.length - seaKeys.size;
  // a bag that cycles through the four resources, so the counts never differ by more than one
  const bag = shuffle(Array.from({ length: landCount }, (_, i) => HIDDEN_RESOURCES[i % HIDDEN_RESOURCES.length]!), rnd);
  const hiddenTiles: Tile[] = hidden.map((k) => {
    const [q, r] = k.split(',').map(Number) as [number, number];
    return { q, r, terrain: seaKeys.has(k) ? 'sea' : RESOURCE_TERRAIN[bag.pop()!], number: null, island: '' };
  });
  hiddenTiles.forEach((t) => byKey.set(hexKey(t.q, t.r), t));
  assignTokens(hiddenTiles, byKey, rnd);
  const islands: IslandInfo[] = [{ id: 'main', hidden: false, bridgeEdges: [], fogHexes: [] }];
  hiddenTiles.forEach((t, i) => {
    t.island = `f${i + 1}`;
    islands.push({ id: t.island, hidden: true, bridgeEdges: [], fogHexes: [hexKey(t.q, t.r)] });
  });
  const ports: Port[] = FOREST_LAKE.map(([q, r, edge], i) => ({ id: `p${i + 1}`, edge: hexEdgeKey(hexKey(q, r), edge), type: 'wood', island: 'main' }));
  // bigger tables: extra 3:1 ports on the lake shore, one beside some of the wood ports (the random side comes from the map seed;
  // drawn last so the 2–4 player map is exactly what it always was)
  const extraPorts = genericPortsFor(playerCount);
  if (extraPorts > 0) {
    const start = rnd() < 0.5 ? 0 : 1;
    const lakeHexes = FOREST_LAKE.map((_, i) => i).filter((i) => (extraPorts === 6 ? true : i % 2 === start));
    for (const i of lakeHexes) {
      const [q, r, edge] = FOREST_LAKE[i]!, side = rnd() < 0.5 ? -1 : 1; // the edge just left or right of the wood port, still facing the forest
      ports.push({ id: `p${ports.length + 1}`, edge: hexEdgeKey(hexKey(q, r), (edge + side + 6) % 6), type: 'generic', island: 'main' });
    }
  }
  return { tiles: [...tiles, ...hiddenTiles], islands, ports, startRobber: '0,0' };
}
