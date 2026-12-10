import { describe, expect, it } from 'vitest';
import { generateMap, getBoard, getView, hexNeighbors, edgeEnds, hexKey } from '../src';
import { newGame } from './helpers';

describe('Black Forest map', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8]) {
    it(`generates a valid map for ${n} players`, () => {
      for (const seed of [1, 2, 3, 99, 12345]) {
        const m = generateMap(n, seed);
        const main = m.tiles.filter((t) => t.island === 'main');
        expect(main.length).toBeGreaterThanOrEqual(n <= 4 ? 19 : n <= 6 ? 30 : 42);
        expect(main.filter((t) => t.terrain === 'desert').length).toBe(n <= 6 ? 1 : 2);
        expect(m.islands.filter((i) => i.hidden).length).toBe(n <= 4 ? 2 : n <= 6 ? 3 : 4);
        // every non-desert land tile has a token; none on desert/sea
        for (const t of m.tiles) expect(t.number === null).toBe(t.terrain === 'desert' || t.terrain === 'sea');
        // no adjacent 6/8
        const at = new Map(m.tiles.map((t) => [hexKey(t.q, t.r), t]));
        for (const t of m.tiles) if (t.number === 6 || t.number === 8)
          for (const nb of hexNeighbors(hexKey(t.q, t.r))) { const o = at.get(nb); expect(!(o && (o.number === 6 || o.number === 8) && o.island === t.island)).toBe(true); }
        // all five resources present on the main island
        expect(new Set(main.map((t) => t.terrain)).size).toBeGreaterThanOrEqual(6);
        // ports are on distinct edges and every edge exists in the board graph
        const b = getBoard(m);
        expect(new Set(m.ports.map((p) => p.edge)).size).toBe(m.ports.length);
        for (const p of m.ports) expect(b.edges.has(p.edge)).toBe(true);
        expect(m.ports.filter((p) => p.type === 'generic').length).toBeGreaterThan(0);
      }
    });
  }
  it('is deterministic for a seed and differs between seeds', () => {
    expect(JSON.stringify(generateMap(4, 5))).toBe(JSON.stringify(generateMap(4, 5)));
    expect(JSON.stringify(generateMap(4, 5))).not.toBe(JSON.stringify(generateMap(4, 6)));
  });
  it('sea lanes cross one strait and end on the hidden island', () => {
    for (const n of [2, 6, 8]) for (const seed of [1, 2, 3]) {
      const m = generateMap(n, seed), b = getBoard(m);
      for (const isl of m.islands.filter((i) => i.hidden)) {
        expect(isl.bridgeEdges.length).toBe(2);
        const [e1, e2] = isl.bridgeEdges.map(edgeEnds) as [[string, string], [string, string]];
        const mid = e1.find((v) => e2.includes(v))!;
        expect(mid).toBeTruthy();
        const start = e1.find((v) => v !== mid)!, end = e2.find((v) => v !== mid)!;
        const landOf = (v: string, id: string) => b.vertices.get(v)!.hexes.some((h) => b.tiles.get(h)!.island === id);
        expect(landOf(start, 'main')).toBe(true);
        expect(landOf(end, isl.id)).toBe(true);
        expect(landOf(mid, 'main')).toBe(false);
        expect(landOf(mid, isl.id)).toBe(false);
      }
    }
  });
});

describe('fog of war', () => {
  it('never sends hidden terrain to clients', () => {
    for (const n of [2, 8]) {
      const s = newGame(n, 3);
      const v = getView(s, 'p0');
      const hidden = s.map.tiles.filter((t) => t.island.startsWith('i'));
      expect(hidden.length).toBeGreaterThan(0);
      for (const t of hidden) expect(v.tiles.some((x) => x.q === t.q && x.r === t.r)).toBe(false);
      for (const p of s.map.ports.filter((p) => p.island !== 'main')) expect(v.ports.some((x) => x.id === p.id)).toBe(false);
      expect(v.tiles.every((t) => t.island === 'main')).toBe(true);
      expect(v.fog.length).toBe(n <= 4 ? 2 : 4);
      // fog is a decoy-padded cloud: bigger than the island itself, so shape/size is not exposed
      for (const f of v.fog) expect(f.hexes.length).toBeGreaterThan(s.map.tiles.filter((t) => t.island === f.id).length);
      const json = JSON.stringify(v);
      expect(json).not.toContain('"i1","hidden"');
      for (const t of hidden) expect(json).not.toContain(`"terrain":"${t.terrain}","number":${t.number},"island":"${t.island}"`);
    }
  });
});
