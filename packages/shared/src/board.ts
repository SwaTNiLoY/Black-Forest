import type { HexKey, MapData, Port, Tile } from './types';
import { edgeKey, hexCorners } from './geometry';

export interface VertexInfo { key: string; hexes: HexKey[]; adj: string[]; edges: string[] }
export interface EdgeInfo { key: string; a: string; b: string; hexes: HexKey[] }
export interface Board {
  tiles: Map<HexKey, Tile>;
  vertices: Map<string, VertexInfo>;
  edges: Map<string, EdgeInfo>;
  /** edge -> island id, for sea-lane (bridge) edges */
  bridge: Map<string, string>;
  portByEdge: Map<string, Port>;
}

const cache = new WeakMap<MapData, Board>();

/** Derived adjacency graph of the whole (server-side) world. Memoised per map object. */
export function getBoard(map: MapData): Board {
  const hit = cache.get(map);
  if (hit) return hit;
  const tiles = new Map<HexKey, Tile>();
  const vertices = new Map<string, VertexInfo>();
  const edges = new Map<string, EdgeInfo>();
  const vtx = (k: string) => {
    let v = vertices.get(k);
    if (!v) { v = { key: k, hexes: [], adj: [], edges: [] }; vertices.set(k, v); }
    return v;
  };
  for (const t of map.tiles) {
    const hk = `${t.q},${t.r}`;
    tiles.set(hk, t);
    const cs = hexCorners(hk);
    cs.forEach((c) => vtx(c).hexes.push(hk));
    for (let i = 0; i < 6; i++) {
      const a = cs[i]!, b = cs[(i + 1) % 6]!;
      const ek = edgeKey(a, b);
      let e = edges.get(ek);
      if (!e) {
        e = { key: ek, a, b, hexes: [] };
        edges.set(ek, e);
        const va = vtx(a), vb = vtx(b);
        va.adj.push(b); vb.adj.push(a);
        va.edges.push(ek); vb.edges.push(ek);
      }
      e.hexes.push(hk);
    }
  }
  const bridge = new Map<string, string>();
  for (const isl of map.islands) for (const e of isl.bridgeEdges) bridge.set(e, isl.id);
  const portByEdge = new Map<string, Port>();
  for (const p of map.ports) portByEdge.set(p.edge, p);
  const board = { tiles, vertices, edges, bridge, portByEdge };
  cache.set(map, board);
  return board;
}
