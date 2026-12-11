import type { HexKey, IslandInfo, MapData, Port, Rand, Resource, TerrainType, Tile } from './types';
import { RESOURCE_TERRAIN } from './types';
import { hexEdgeKey, hexKey, hexNeighbors } from './geometry';
import { mulberry32, shuffle } from './rng';

/**
 * BLACK FOREST – the visible part of the map is fixed (a ring of forest around a lake with a desert island and
 * six 2:1 wood ports). Everything around it is fog: each fog hex hides land or sea (decided by the map seed on the
 * server) and is revealed when a road or settlement is built next to it.
 * Coordinates are axial (q, r), pointy-top, centre = desert at (0,0).
 */
export const FOREST_VISIBLE: ReadonlyArray<readonly [number, number, TerrainType, number | null]> = [
  [2, -4, 'fields', 9],
  [1, -3, 'forest', 8], [2, -3, 'forest', 12],
  [-1, -2, 'forest', 6], [0, -2, 'forest', 3], [1, -2, 'forest', 9], [2, -2, 'forest', 5], [3, -2, 'forest', 2], [4, -2, 'pasture', 6],
  [-2, -1, 'forest', 4], [-1, -1, 'forest', 5], [2, -1, 'forest', 4], [3, -1, 'forest', 6],
  [-2, 0, 'forest', 8], [0, 0, 'desert', null], [2, 0, 'forest', 9],
  [-3, 1, 'forest', 10], [-2, 1, 'forest', 9], [1, 1, 'forest', 11], [2, 1, 'forest', 4],
  [-3, 2, 'forest', 5], [-2, 2, 'forest', 4], [-1, 2, 'forest', 10], [0, 2, 'forest', 5], [1, 2, 'forest', 10],
  [-3, 3, 'mountains', 8], [-2, 3, 'forest', 5], [-1, 3, 'forest', 9],
  [-3, 4, 'pasture', 9],
];
/** the six water hexes around the desert island; each holds a 2:1 wood port on the edge facing away from the centre */
export const FOREST_LAKE: ReadonlyArray<readonly [number, number, number]> = [
  [0, -1, 5], [1, -1, 0], [-1, 0, 4], [1, 0, 1], [-1, 1, 3], [0, 1, 2],
];
/** fog radius (hexes from the desert): 4 reproduces the original board; bigger for 5+ players */
export const fogRadiusFor = (playerCount: number) => (playerCount <= 4 ? 4 : playerCount <= 6 ? 5 : 6);

const BASE_TOKENS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
/** what lies in the fog: brick/wheat/ore are scarce on the visible ring, so the fog is rich in them */
const HIDDEN_WEIGHTS: Array<[Resource, number]> = [['brick', 5], ['wheat', 4], ['ore', 4], ['sheep', 4], ['wood', 2]];

function weighted<T>(items: Array<[T, number]>, rnd: Rand): T {
  let roll = rnd() * items.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of items) { roll -= w; if (roll <= 0) return v; }
  return items[0]![0];
}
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

/** Deterministic for a given (playerCount, seed); the visible board never changes. */
export function generateMap(playerCount: number, seed: number): MapData {
  const rnd = mulberry32(seed);
  const radius = fogRadiusFor(playerCount);
  const tiles: Tile[] = FOREST_VISIBLE.map(([q, r, terrain, number]) => ({ q, r, terrain, number, island: 'main' }));
  const known = new Set<HexKey>(tiles.map((t) => hexKey(t.q, t.r)));
  FOREST_LAKE.forEach(([q, r]) => known.add(hexKey(q, r)));

  const hidden = hexesWithin(radius).filter((k) => !known.has(k));
  const hiddenTiles: Tile[] = hidden.map((k) => {
    const [q, r] = k.split(',').map(Number) as [number, number];
    const sea = rnd() < (dist0(k) === radius ? 0.34 : 0.16);
    return { q, r, terrain: sea ? 'sea' : RESOURCE_TERRAIN[weighted(HIDDEN_WEIGHTS, rnd)], number: null, island: '' };
  });
  // number tokens for hidden land; never put two red numbers (6/8) side by side, also against the visible ring
  const byKey = new Map<HexKey, Tile>([...tiles, ...hiddenTiles].map((t) => [hexKey(t.q, t.r), t]));
  const land = hiddenTiles.filter((t) => t.terrain !== 'sea');
  for (let attempt = 0; attempt < 600; attempt++) {
    const bag = shuffle(tokenBag(land.length, rnd), rnd);
    land.forEach((t, i) => (t.number = bag[i]!));
    const red = (x?: Tile) => !!x && (x.number === 6 || x.number === 8);
    if (!land.some((t) => red(t) && hexNeighbors(hexKey(t.q, t.r)).some((n) => red(byKey.get(n))))) break;
  }
  const islands: IslandInfo[] = [{ id: 'main', hidden: false, bridgeEdges: [], fogHexes: [] }];
  hiddenTiles.forEach((t, i) => {
    t.island = `f${i + 1}`;
    islands.push({ id: t.island, hidden: true, bridgeEdges: [], fogHexes: [hexKey(t.q, t.r)] });
  });
  const ports: Port[] = FOREST_LAKE.map(([q, r, edge], i) => ({ id: `p${i + 1}`, edge: hexEdgeKey(hexKey(q, r), edge), type: 'wood', island: 'main' }));
  return { tiles: [...tiles, ...hiddenTiles], islands, ports, startRobber: '0,0' };
}
