import { describe, expect, it } from 'vitest';
import { FOREST_LAKE, FOREST_VISIBLE, generateMap, getBoard, getView, hexEdgeKey, hexKey, hexNeighbors, hexesWithin, fogRadiusFor, legalSettlementVertices, type Tile } from '../src';
import { newGame } from './helpers';

describe('Black Forest map (exact layout)', () => {
  it('starts with only the forest ring, the desert island and the lake visible', () => {
    const m = generateMap(4, 1);
    const main = m.tiles.filter((t) => t.island === 'main');
    expect(main.length).toBe(25);
    expect(main.filter((t) => t.terrain === 'forest').length).toBe(24);
    expect(main.filter((t) => t.terrain === 'desert').length).toBe(1);
    expect(main.every((t) => t.terrain === 'forest' || t.terrain === 'desert')).toBe(true); // wheat/sheep/ore start under clouds
    const at = (q: number, r: number) => main.find((t) => t.q === q && t.r === r)!;
    expect(at(0, 0).terrain).toBe('desert');
    expect(at(-2, 0)).toMatchObject({ terrain: 'forest', number: 8 });
    expect(at(1, -3)).toMatchObject({ terrain: 'forest', number: 8 });
    for (const [q, r] of [[2, -4], [4, -2], [-3, 3], [-3, 4]]) expect(main.some((t) => t.q === q && t.r === r)).toBe(false);
    expect(m.startRobber).toBe('0,0');
    for (const [q, r] of FOREST_LAKE) expect(m.tiles.some((t) => t.q === q && t.r === r)).toBe(false);
  });
  it('is the same visible board for every seed, and for every table of up to 4 players', () => {
    const vis = (n: number, s: number) => JSON.stringify(generateMap(n, s).tiles.filter((t) => t.island === 'main'));
    expect(vis(2, 1)).toBe(vis(4, 99));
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
    for (const [n, expected] of [[2, 30], [4, 30], [5, 24], [6, 24], [7, 66], [8, 66]] as const) {
      const m = generateMap(n, 3);
      expect(m.islands.filter((i) => i.hidden).length).toBe(expected);
      expect(hexesWithin(fogRadiusFor(n)).length - (n >= 7 ? 61 : n >= 5 ? 37 : 31)).toBe(expected);
      for (const i of m.islands.filter((x) => x.hidden)) expect(i.fogHexes).toHaveLength(1);
    }
  });
  it('the fog hides mostly land, split evenly between brick, sheep, wheat and ore, with only a few sea hexes on the edge', () => {
    for (const n of [2, 4, 6, 8]) for (const seed of [1, 2, 3, 77, 4242]) {
      const m = generateMap(n, seed), hidden = m.tiles.filter((t) => t.island !== 'main');
      const sea = hidden.filter((t) => t.terrain === 'sea'), land = hidden.filter((t) => t.terrain !== 'sea');
      const count = (terr: string) => land.filter((t) => t.terrain === terr).length;
      const counts = [count('hills'), count('pasture'), count('fields'), count('mountains')];
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1); // balanced
      expect(count('forest')).toBe(0); // the forest ring already has plenty of wood
      expect(sea.length / hidden.length).toBeLessThanOrEqual(0.1); // few empty clouds
      expect(sea.length).toBeGreaterThan(0);
      const radius = fogRadiusFor(n);
      for (const t of sea) expect(Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(t.q + t.r))).toBe(radius); // sea only on the outer edge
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

describe('big tables start with a third layer of trees', () => {
  it('7–8 players: every hex within 4 of the desert is a visible forest (54 trees), clouds start beyond that', () => {
    for (const n of [7, 8]) for (const seed of [1, 2, 3]) {
      const m = generateMap(n, seed), main = m.tiles.filter((t) => t.island === 'main');
      expect(main).toHaveLength(55);
      expect(main.filter((t) => t.terrain === 'forest')).toHaveLength(54);
      expect(main.every((t) => t.terrain === 'forest' || t.terrain === 'desert')).toBe(true);
      expect(main.filter((t) => t.terrain === 'forest').every((t) => t.number !== null && t.number !== 7)).toBe(true);
      // the original ring keeps its exact numbers
      for (const [q, r, , num] of FOREST_VISIBLE) expect(main.find((t) => t.q === q && t.r === r)!.number).toBe(num);
      // no cloud closer than 5 hexes from the desert
      for (const t of m.tiles.filter((x) => x.island !== 'main')) expect(Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(t.q + t.r))).toBeGreaterThanOrEqual(5);
    }
    expect(JSON.stringify(generateMap(8, 5))).toBe(JSON.stringify(generateMap(8, 5)));
  });
  it('gives 8 players plenty of room: worst-case packing of legal corners fits far more than 16 settlements', () => {
    const s = newGame(8, 3), legal = legalSettlementVertices(s, 'p0'), b = getBoard(s.map);
    let worst = Infinity;
    for (let k = 0; k < 300; k++) {
      const order = [...legal].sort(() => Math.random() - 0.5), used = new Set<string>(); let n = 0;
      for (const v of order) { if (used.has(v) || b.vertices.get(v)!.adj.some((a) => used.has(a))) continue; used.add(v); n++; }
      worst = Math.min(worst, n);
    }
    expect(legal.length).toBeGreaterThan(80);
    expect(worst).toBeGreaterThanOrEqual(24);
  });
});

describe('map size and ports by table size', () => {
  it('2–4: the original 24 trees / 30 clouds; 5–6: compact 30 trees / 24 clouds; 7–8: big 54 trees / 66 clouds', () => {
    const shape = (n: number) => { const m = generateMap(n, 4); return [m.tiles.filter((t) => t.terrain === 'forest' && t.island === 'main').length, m.tiles.filter((t) => t.island !== 'main').length]; };
    expect([2, 3, 4].map(shape)).toEqual([[24, 30], [24, 30], [24, 30]]);
    expect([5, 6].map(shape)).toEqual([[30, 24], [30, 24]]);
    expect([7, 8].map(shape)).toEqual([[54, 66], [54, 66]]);
    // the 5–6 board keeps every original ring number and only adds the six corner hexes
    const m4 = generateMap(4, 4).tiles.filter((t) => t.island === 'main'), m6 = generateMap(6, 4).tiles.filter((t) => t.island === 'main');
    for (const t of m4) expect(m6.find((x) => x.q === t.q && x.r === t.r)).toMatchObject({ terrain: t.terrain, number: t.number });
    expect(m6.length - m4.length).toBe(6);
  });
  it('ports: 6 wood 2:1 everywhere (unchanged), plus 3 generic 3:1 for 5–6 and 6 for 7–8 — all on forest-facing lake shore edges', () => {
    const wood4 = generateMap(4, 1).ports.map((p) => p.edge);
    for (const [n, generic] of [[2, 0], [4, 0], [5, 3], [6, 3], [7, 6], [8, 6]] as const) for (const seed of [1, 2, 3, 9]) {
      const m = generateMap(n, seed), b = getBoard(m);
      expect(m.ports.filter((p) => p.type === 'wood').map((p) => p.edge)).toEqual(wood4); // the original six, in the original places
      expect(m.ports.filter((p) => p.type === 'generic')).toHaveLength(generic);
      expect(m.ports).toHaveLength(6 + generic);
      expect(new Set(m.ports.map((p) => p.edge)).size).toBe(m.ports.length); // no two ports on one edge
      for (const p of m.ports) {
        const e = b.edges.get(p.edge)!; expect(e).toBeTruthy();
        expect(e.hexes.some((h) => b.tiles.get(h)!.island === 'main' && b.tiles.get(h)!.terrain === 'forest')).toBe(true); // a forest on the shore side
        expect(e.hexes.every((h) => b.tiles.get(h)!.island === 'main')).toBe(true); // never hidden by a cloud
      }
    }
    expect(JSON.stringify(generateMap(7, 5).ports)).toBe(JSON.stringify(generateMap(7, 5).ports)); // deterministic
  });
  it('the compact 5–6 board still has room for 12 opening settlements, even in the worst packing', () => {
    const s = newGame(6, 3), legal = legalSettlementVertices(s, 'p0'), b = getBoard(s.map);
    let worst = Infinity;
    for (let k = 0; k < 400; k++) {
      const order = [...legal].sort(() => Math.random() - 0.5), used = new Set<string>(); let n = 0;
      for (const v of order) { if (used.has(v) || b.vertices.get(v)!.adj.some((a) => used.has(a))) continue; used.add(v); n++; }
      worst = Math.min(worst, n);
    }
    expect(worst).toBeGreaterThanOrEqual(14);
  });
});
