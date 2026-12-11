import { describe, expect, it } from 'vitest';
import { FOREST_LAKE, FOREST_VISIBLE, generateMap, getBoard, getView, hexEdgeKey, hexKey, hexNeighbors, hexesWithin, fogRadiusFor, type Tile } from '../src';
import { newGame } from './helpers';

describe('Black Forest map (exact layout)', () => {
  it('reproduces the original visible board', () => {
    const m = generateMap(4, 1);
    const main = m.tiles.filter((t) => t.island === 'main');
    expect(main.length).toBe(29);
    const count = (terr: string) => main.filter((t) => t.terrain === terr).length;
    expect(count('forest')).toBe(24); expect(count('pasture')).toBe(2); expect(count('fields')).toBe(1); expect(count('mountains')).toBe(1); expect(count('desert')).toBe(1);
    const at = (q: number, r: number) => main.find((t) => t.q === q && t.r === r)!;
    expect(at(0, 0).terrain).toBe('desert');
    expect(at(2, -4)).toMatchObject({ terrain: 'fields', number: 9 });
    expect(at(4, -2)).toMatchObject({ terrain: 'pasture', number: 6 });
    expect(at(-3, 3)).toMatchObject({ terrain: 'mountains', number: 8 });
    expect(at(-3, 4)).toMatchObject({ terrain: 'pasture', number: 9 });
    expect(at(-2, 0)).toMatchObject({ terrain: 'forest', number: 8 });
    expect(m.startRobber).toBe('0,0');
    // the lake: six water hexes around the desert, no land there
    for (const [q, r] of FOREST_LAKE) expect(m.tiles.some((t) => t.q === q && t.r === r)).toBe(false);
  });
  it('is the same visible board for every seed and player count', () => {
    const vis = (n: number, s: number) => JSON.stringify(generateMap(n, s).tiles.filter((t) => t.island === 'main'));
    expect(vis(2, 1)).toBe(vis(8, 99));
    expect(vis(4, 5)).toBe(JSON.stringify(FOREST_VISIBLE.map(([q, r, terrain, number]) => ({ q, r, terrain, number, island: 'main' }))));
  });
  it('has six 2:1 wood ports on the lake shore, each on a real land edge', () => {
    const m = generateMap(4, 1), b = getBoard(m);
    expect(m.ports).toHaveLength(6);
    for (const p of m.ports) { expect(p.type).toBe('wood'); expect(b.edges.get(p.edge)!.hexes.length).toBeGreaterThan(0); }
    expect(new Set(m.ports.map((p) => p.edge)).size).toBe(6);
    expect(m.ports[0]!.edge).toBe(hexEdgeKey(hexKey(0, -1), 5));
  });
  it('fills the fog (26 hexes for 2–4 players, more rings for bigger tables)', () => {
    for (const [n, expected] of [[2, 26], [4, 26], [5, 56], [6, 56], [7, 92], [8, 92]] as const) {
      const m = generateMap(n, 3);
      expect(m.islands.filter((i) => i.hidden).length).toBe(expected);
      expect(hexesWithin(fogRadiusFor(n)).length - 35).toBe(expected);
      for (const i of m.islands.filter((x) => x.hidden)) expect(i.fogHexes).toHaveLength(1);
    }
  });
  it('hides a seeded mix of land and sea, never a 7, never touching red numbers', () => {
    for (const seed of [1, 2, 3, 77, 4242]) {
      const m = generateMap(4, seed);
      const hidden = m.tiles.filter((t) => t.island !== 'main');
      expect(hidden.some((t) => t.terrain === 'sea')).toBe(true);
      expect(new Set(hidden.map((t) => t.terrain)).has('hills')).toBe(true); // brick exists somewhere in the fog
      for (const t of hidden) expect(t.number === null).toBe(t.terrain === 'sea');
      expect(hidden.every((t) => t.number !== 7)).toBe(true);
      const at = new Map<string, Tile>(m.tiles.map((t) => [hexKey(t.q, t.r), t]));
      for (const t of hidden) if (t.number === 6 || t.number === 8)
        for (const nb of hexNeighbors(hexKey(t.q, t.r))) { const o = at.get(nb); expect(!(o && (o.number === 6 || o.number === 8))).toBe(true); }
    }
    expect(JSON.stringify(generateMap(4, 5))).toBe(JSON.stringify(generateMap(4, 5)));
    expect(JSON.stringify(generateMap(4, 5))).not.toBe(JSON.stringify(generateMap(4, 6)));
  });
});

describe('fog of war', () => {
  it('never sends hidden terrain to clients', () => {
    for (const n of [2, 8]) {
      const s = newGame(n, 3);
      const v = getView(s, 'p0');
      const hidden = s.map.tiles.filter((t) => t.island !== 'main');
      expect(v.fog.length).toBe(hidden.length);
      for (const t of hidden) expect(v.tiles.some((x) => x.q === t.q && x.r === t.r)).toBe(false);
      expect(v.tiles.every((t) => t.island === 'main')).toBe(true);
      // fog clouds look identical for land and sea: they carry only a position
      for (const f of v.fog) expect(Object.keys(f).sort()).toEqual(['bridgeEdges', 'hexes', 'id']);
      const json = JSON.stringify(v);
      for (const t of hidden.filter((x) => x.number)) expect(json).not.toContain(`"number":${t.number},"island":"${t.island}"`);
      expect(json).not.toContain('"island":"f');
    }
  });
});
