import type { HexKey } from './types';

/**
 * Pointy-top axial hex grid. Vertices use exact integer keys so that the same
 * corner computed from different hexes always yields the identical string.
 *   vertex X = 2q + r + dx,  Y = 3r + dy   (units: X*sqrt3/2, Y*1/2 of hex size)
 */
export const hexKey = (q: number, r: number): HexKey => `${q},${r}`;
export const parseHex = (k: HexKey) => {
  const [q, r] = k.split(',').map(Number);
  return { q: q!, r: r! };
};
/** neighbour across edge i (edge i joins corner i and corner i+1) */
export const HEX_DIRS: ReadonlyArray<readonly [number, number]> = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];
const CORNERS: ReadonlyArray<readonly [number, number]> = [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]];

export const hexNeighbor = (k: HexKey, i: number): HexKey => {
  const { q, r } = parseHex(k);
  const d = HEX_DIRS[((i % 6) + 6) % 6]!;
  return hexKey(q + d[0], r + d[1]);
};
export const hexNeighbors = (k: HexKey): HexKey[] => [0, 1, 2, 3, 4, 5].map((i) => hexNeighbor(k, i));
export function hexDistance(a: HexKey, b: HexKey): number {
  const A = parseHex(a), B = parseHex(b);
  const dq = A.q - B.q, dr = A.r - B.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}
export function cornerKey(k: HexKey, i: number): string {
  const { q, r } = parseHex(k);
  const c = CORNERS[((i % 6) + 6) % 6]!;
  return `${2 * q + r + c[0]},${3 * r + c[1]}`;
}
export const hexCorners = (k: HexKey): string[] => [0, 1, 2, 3, 4, 5].map((i) => cornerKey(k, i));
export const edgeKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const edgeEnds = (e: string): [string, string] => e.split('|') as [string, string];
export const hexEdgeKey = (k: HexKey, i: number): string => edgeKey(cornerKey(k, i), cornerKey(k, i + 1));

/** Pixel helpers for renderers (size = hex circumradius). */
export function vertexPoint(v: string, size = 1) {
  const [X, Y] = v.split(',').map(Number);
  return { x: (X! * size * Math.sqrt(3)) / 2, y: (Y! * size) / 2 };
}
export function hexCenter(k: HexKey, size = 1) {
  const { q, r } = parseHex(k);
  return { x: size * Math.sqrt(3) * (q + r / 2), y: size * 1.5 * r };
}
