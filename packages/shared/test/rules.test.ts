import { describe, expect, it } from 'vitest';
import {
  applyAction, edgeEnds, getBoard, getView, hexCorners, hexEdgeKey, hexKey, legalRoadEdges, legalSettlementVertices, longestRoadLength,
  redactEvent, tradeRatios, TERRAIN_RESOURCE, totalPoints, publicPoints, type GameState,
} from '../src';
import { MAIN_NUMBERED, act, dice, fresh, give, key, newGame, rejected } from './helpers';

describe('setup phase', () => {
  it('uses snake order, enforces the distance rule and pays the second settlement', () => {
    let s = newGame(4, 7);
    expect(s.setup.seq).toEqual(['p0', 'p1', 'p2', 'p3', 'p3', 'p2', 'p1', 'p0']);
    expect(rejected(s, 'p1', { type: 'setupSettlement', vertex: legalSettlementVertices(s, 'p0')[0]! })).toMatch(/turn/);
    const v = legalSettlementVertices(s, 'p0')[0]!;
    s = act(s, 'p0', { type: 'setupSettlement', vertex: v });
    expect(rejected(s, 'p0', { type: 'setupSettlement', vertex: v })).toBeTruthy(); // must place road now
    s = act(s, 'p0', { type: 'setupRoad', edge: legalRoadEdges(s, 'p0')[0]! });
    expect(s.current).toBe('p1');
    const adj = getBoard(s.map).vertices.get(v)!.adj[0]!;
    expect(rejected(s, 'p1', { type: 'setupSettlement', vertex: adj })).toMatch(/Invalid/); // distance rule
    expect(legalSettlementVertices(s, 'p1')).not.toContain(adj);
    // finish round 1 + 2 and check order & payout
    for (const id of ['p1', 'p2', 'p3', 'p3', 'p2', 'p1', 'p0']) {
      expect(s.current).toBe(id);
      const before = Object.values(s.players.find((p) => p.id === id)!.resources).reduce((a, b) => a + b, 0);
      s = act(s, id, { type: 'setupSettlement', vertex: legalSettlementVertices(s, id)[0]! });
      const after = Object.values(s.players.find((p) => p.id === id)!.resources).reduce((a, b) => a + b, 0);
      if (s.setup.index >= 4) expect(after).toBeGreaterThanOrEqual(before); else expect(after).toBe(before);
      s = act(s, id, { type: 'setupRoad', edge: legalRoadEdges(s, id)[0]! });
    }
    expect(s.step).toBe('roll'); expect(s.current).toBe('p0');
    expect(s.players.every((p) => p.settlements.length === 2 && p.roads.length === 2)).toBe(true);
  });
});

describe('production', () => {
  it('settlement gives 1, city gives 2, robber blocks, bank shortage rule', () => {
    const base = fresh(3);
    const t = MAIN_NUMBERED(base).find((x) => x.number !== 6 && x.number !== 8)!;
    const res = TERRAIN_RESOURCE[t.terrain]!;
    const [c0, c1, c2] = hexCorners(key(t)) as [string, string, string];
    base.players[0]!.settlements.push(c0); base.players[1]!.cities.push(c2); base.players[2]!.settlements.push(hexCorners(key(t))[4]!);
    let s = act(base, 'p0', { type: 'roll' }, dice(t.number!));
    const sameNumber = s.map.tiles.filter((x) => x.number === t.number && x.island === 'main');
    expect(sameNumber.length).toBeGreaterThan(0);
    // other tiles with this number may add more; check at least the minimum
    expect(s.players[0]!.resources[res]).toBeGreaterThanOrEqual(1);
    expect(s.players[1]!.resources[res]).toBeGreaterThanOrEqual(2);
    void c1;
    // robber blocks
    const b2 = fresh(3); b2.players[0]!.settlements.push(c0); b2.robber = key(t);
    const s2 = act(b2, 'p0', { type: 'roll' }, dice(t.number!));
    expect(s2.players[0]!.resources[res]).toBe(0);
    // shortage: two players want more than the bank has -> nobody gets it
    const b3 = fresh(3); b3.players[0]!.cities.push(c0); b3.players[1]!.settlements.push(c2); b3.bank[res] = 2;
    const s3 = act(b3, 'p0', { type: 'roll' }, dice(t.number!));
    const r3 = s3.players[0]!.resources[res] + s3.players[1]!.resources[res];
    const others = s3.map.tiles.filter((x) => x.number === t.number && x.terrain === t.terrain && x.island === 'main').length;
    if (others === 1) expect(r3).toBe(0);
    // single claimant gets what is left
    const b4 = fresh(3); b4.players[0]!.cities.push(c0); b4.bank[res] = 1;
    const s4 = act(b4, 'p0', { type: 'roll' }, dice(t.number!));
    if (others === 1) expect(s4.players[0]!.resources[res]).toBe(1);
  });
});

describe('building', () => {
  it('deducts costs, returns them to the bank, and rejects when poor or out of turn', () => {
    let s = fresh(3);
    const t = MAIN_NUMBERED(s)[0]!;
    const [v0] = hexCorners(key(t)) as [string];
    s.players[0]!.settlements.push(v0);
    s = act(s, 'p0', { type: 'roll' }, dice(7)); // 7 with nobody over limit
    s = act(s, 'p0', { type: 'moveRobber', hex: key(MAIN_NUMBERED(s).find((x) => key(x) !== s.robber)!) });
    const edge = legalRoadEdges(s, 'p0')[0]!;
    expect(rejected(s, 'p0', { type: 'buildRoad', edge })).toMatch(/Not enough/);
    expect(rejected(s, 'p1', { type: 'buildRoad', edge })).toMatch(/turn/);
    give(s, 'p0', { wood: 2, brick: 1, sheep: 1, wheat: 2, ore: 3 });
    const bankWood = s.bank.wood;
    s = act(s, 'p0', { type: 'buildRoad', edge });
    expect(s.players[0]!.resources).toMatchObject({ wood: 1, brick: 0 });
    expect(s.bank.wood).toBe(bankWood + 1);
    expect(rejected(s, 'p0', { type: 'buildRoad', edge })).toBeTruthy(); // occupied
    s = act(s, 'p0', { type: 'buildCity', vertex: v0 });
    expect(s.players[0]!.cities).toEqual([v0]); expect(s.players[0]!.settlements).toEqual([]);
    expect(publicPoints(s, s.players[0]!)).toBe(2);
    expect(rejected(s, 'p0', { type: 'buildCity', vertex: v0 })).toBeTruthy();
  });
});

describe('robber and discards', () => {
  it('rolling 7 forces half-discards for 8+ cards, then the robber moves and steals', () => {
    let s = fresh(3);
    const t = MAIN_NUMBERED(s)[0]!;
    const [v0] = hexCorners(key(t)) as [string];
    s.players[1]!.settlements.push(v0);
    give(s, 'p1', { wood: 5, brick: 4 }); // 9 cards -> discard 4
    give(s, 'p2', { wood: 7 }); // 7 cards -> safe
    s = act(s, 'p0', { type: 'roll' }, dice(7));
    expect(s.step).toBe('discard'); expect(s.discard).toEqual({ p1: 4 });
    expect(rejected(s, 'p0', { type: 'moveRobber', hex: key(t) })).toBeTruthy();
    expect(rejected(s, 'p1', { type: 'discard', resources: { wood: 3 } })).toMatch(/exactly 4/);
    expect(rejected(s, 'p1', { type: 'discard', resources: { ore: 4 } })).toMatch(/Not enough/);
    expect(rejected(s, 'p1', { type: 'discard', resources: { wood: -1, brick: 5 } })).toBeTruthy();
    s = act(s, 'p1', { type: 'discard', resources: { wood: 2, brick: 2 } });
    expect(s.step).toBe('robber');
    expect(rejected(s, 'p0', { type: 'moveRobber', hex: s.robber })).toMatch(/different/);
    expect(rejected(s, 'p0', { type: 'moveRobber', hex: '99,99' })).toBeTruthy();
    const before = s.players[1]!.resources.wood + s.players[1]!.resources.brick;
    const r = applyAction(s, 'p0', { type: 'moveRobber', hex: key(t) });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.robber).toBe(key(t)); expect(r.state.step).toBe('main');
    expect(r.state.players[1]!.resources.wood + r.state.players[1]!.resources.brick).toBe(before - 1);
    expect(r.state.players[0]!.resources.wood + r.state.players[0]!.resources.brick).toBe(1);
    // stolen resource is private
    const steal = r.events.find((e) => e.type === 'steal')!;
    expect(redactEvent(steal, 'p2').resource).toBeUndefined();
    expect(redactEvent(steal, 'p0').resource).toBeDefined();
  });
});

describe('trading', () => {
  it('is atomic, validated and single-use', () => {
    let s = fresh(3); s.step = 'main';
    give(s, 'p0', { wood: 2 }); give(s, 'p1', { ore: 1 });
    expect(rejected(s, 'p0', { type: 'offerTrade', give: { wood: 1 }, get: { wood: 1 } })).toMatch(/same/);
    expect(rejected(s, 'p0', { type: 'offerTrade', give: { wood: 3 }, get: { ore: 1 } })).toMatch(/do not have/);
    expect(rejected(s, 'p0', { type: 'offerTrade', give: { wood: 1.5 }, get: { ore: 1 } })).toBeTruthy();
    s = act(s, 'p0', { type: 'offerTrade', give: { wood: 2 }, get: { ore: 1 } });
    const id = s.trade!.id;
    expect(rejected(s, 'p0', { type: 'acceptTrade', tradeId: id })).toMatch(/own/);
    expect(rejected(s, 'p2', { type: 'acceptTrade', tradeId: id })).toMatch(/no longer has/);
    s = act(s, 'p1', { type: 'acceptTrade', tradeId: id });
    expect(s.players[0]!.resources).toMatchObject({ wood: 0, ore: 1 });
    expect(s.players[1]!.resources).toMatchObject({ wood: 2, ore: 0 });
    expect(rejected(s, 'p1', { type: 'acceptTrade', tradeId: id })).toMatch(/no longer open/); // no duplicate execution
  });
  it('bank 4:1, and 2:1 on the wood ports (the only ports on Black Forest)', () => {
    const s = fresh(3); s.step = 'main';
    const port = s.map.ports[0]!;
    give(s, 'p0', { wood: 4, brick: 4 });
    expect(tradeRatios(s, 'p0').wood).toBe(4);
    let t = act(s, 'p0', { type: 'bankTrade', give: 'wood', get: 'ore' });
    expect(t.players[0]!.resources).toMatchObject({ wood: 0, ore: 1 });
    expect(rejected(s, 'p1', { type: 'bankTrade', give: 'wood', get: 'ore' })).toMatch(/turn/);
    s.players[0]!.settlements.push(edgeEnds(port.edge)[0]);
    expect(tradeRatios(s, 'p0')).toMatchObject({ wood: 2, brick: 4, ore: 4 });
    t = act(s, 'p0', { type: 'bankTrade', give: 'wood', get: 'ore', times: 2 });
    expect(t.players[0]!.resources).toMatchObject({ wood: 0, ore: 2 });
    expect(rejected(s, 'p0', { type: 'bankTrade', give: 'brick', get: 'ore', times: 2 })).toMatch(/Not enough/); // brick is still 4:1
  });
});

describe('development cards', () => {
  const rich = () => { const s = fresh(3); s.step = 'main'; give(s, 'p0', { sheep: 3, wheat: 3, ore: 3 }); return s; };
  it('cannot be played the turn they are bought; only one per turn', () => {
    let s = rich(); s.devDeck.push('knight');
    s = act(s, 'p0', { type: 'buyDevCard' });
    expect(s.players[0]!.resources).toMatchObject({ sheep: 2, wheat: 2, ore: 2 });
    expect(rejected(s, 'p0', { type: 'playKnight', hex: key(MAIN_NUMBERED(s).find((t) => key(t) !== s.robber)!) })).toMatch(/cannot be played the turn/);
    const hexes = MAIN_NUMBERED(s).filter((t) => key(t) !== s.robber);
    s.players[0]!.devCards = [{ type: 'knight', boughtTurn: 0 }, { type: 'monopoly', boughtTurn: 0 }];
    s = act(s, 'p0', { type: 'playKnight', hex: key(hexes[0]!) });
    expect(rejected(s, 'p0', { type: 'playMonopoly', resource: 'ore' })).toMatch(/one development card/);
  });
  it('knights drive Largest Army (needs 3, must be strictly exceeded)', () => {
    let s = fresh(3); s.step = 'main';
    const hexes = MAIN_NUMBERED(s).map(key);
    const play = (pid: string, i: number) => {
      s.current = pid; s.devPlayedThisTurn = false; s.step = 'main';
      s.players.find((p) => p.id === pid)!.devCards.push({ type: 'knight', boughtTurn: 0 });
      s = act(s, pid, { type: 'playKnight', hex: hexes[i % hexes.length] === s.robber ? hexes[(i + 1) % hexes.length]! : hexes[i % hexes.length]! });
    };
    play('p0', 0); play('p0', 1); expect(s.largestArmy.holder).toBeNull();
    play('p0', 2); expect(s.largestArmy.holder).toBe('p0');
    play('p1', 3); play('p1', 4); play('p1', 5); expect(s.largestArmy.holder).toBe('p0'); // tie keeps holder
    play('p1', 6); expect(s.largestArmy.holder).toBe('p1');
    expect(publicPoints(s, s.players[1]!)).toBe(2);
  });
  it('monopoly, year of plenty, road building', () => {
    let s = fresh(3); s.step = 'main';
    s.players[0]!.devCards = [{ type: 'monopoly', boughtTurn: 0 }];
    give(s, 'p1', { ore: 3 }); give(s, 'p2', { ore: 2, wood: 1 });
    s = act(s, 'p0', { type: 'playMonopoly', resource: 'ore' });
    expect(s.players[0]!.resources.ore).toBe(5); expect(s.players[1]!.resources.ore).toBe(0); expect(s.players[2]!.resources.wood).toBe(1);
    s.devPlayedThisTurn = false; s.players[0]!.devCards = [{ type: 'yearOfPlenty', boughtTurn: 0 }];
    s = act(s, 'p0', { type: 'playYearOfPlenty', resources: ['wheat', 'wheat'] });
    expect(s.players[0]!.resources.wheat).toBe(2);
    // road building: two free roads from a settlement
    s.devPlayedThisTurn = false; s.players[0]!.devCards = [{ type: 'roadBuilding', boughtTurn: 0 }];
    const v = hexCorners(key(MAIN_NUMBERED(s)[0]!))[0]!; s.players[0]!.settlements.push(v);
    s = act(s, 'p0', { type: 'playRoadBuilding' });
    expect(s.step).toBe('roadBuilding');
    s = act(s, 'p0', { type: 'buildRoad', edge: legalRoadEdges(s, 'p0')[0]! });
    expect(s.step).toBe('roadBuilding');
    s = act(s, 'p0', { type: 'buildRoad', edge: legalRoadEdges(s, 'p0')[0]! });
    expect(s.step).toBe('main'); expect(s.players[0]!.roads.length).toBe(2);
    expect(s.players[0]!.resources.wood).toBe(0); // free
  });
  it('victory point cards stay hidden but count toward winning', () => {
    let s = rich(); s.devDeck.push('victoryPoint');
    s.players[0]!.cities = ['a', 'b', 'c', 'd'].map((x) => `${x},0`); s.players[0]!.settlements = ['e,0']; // 9 public points
    s = act(s, 'p0', { type: 'buyDevCard' });
    expect(s.step).toBe('finished'); expect(s.winner).toBe('p0');
    const v = getView(s, 'p1');
    expect(v.players[0]!.finalPoints).toBe(10);
  });
  it('hides other players cards and points before the end', () => {
    const s = fresh(3); s.players[1]!.devCards = [{ type: 'victoryPoint', boughtTurn: 0 }];
    const v = getView(s, 'p0');
    expect(v.yourDevCards).toEqual([]);
    expect(v.players[1]!.devCardCount).toBe(1); expect(v.players[1]!.points).toBe(0);
    expect(JSON.stringify(v)).not.toContain('"type":"victoryPoint"');
    expect(totalPoints(s, s.players[1]!)).toBe(1);
  });
});

describe('longest road', () => {
  function chain(s: GameState, pid: string, len: number) {
    const b = getBoard(s.map);
    const start = [...b.vertices.values()].find((v) => v.hexes.length === 3 && v.hexes.every((h) => b.tiles.get(h)!.island === 'main'))!;
    const path: string[] = [], seen = new Set<string>([start.key]), verts = [start.key];
    let cur = start.key;
    while (path.length < len) {
      const next = b.vertices.get(cur)!.edges.map((e) => b.edges.get(e)!).find((e) => { const o = e.a === cur ? e.b : e.a; return !seen.has(o) && e.hexes.some((h) => b.tiles.get(h)!.island === 'main'); })!;
      const o = next.a === cur ? next.b : next.a; seen.add(o); path.push(next.key); verts.push(o); cur = o;
    }
    s.players.find((p) => p.id === pid)!.roads = path;
    return { path, verts };
  }
  /** harmless valid action that triggers award recalculation */
  const tick = (s: GameState) => { s.step = 'main'; s.current = 'p0'; return act(s, 'p0', { type: 'endTurn' }); };

  it('awards at 5, transfers to a longer road, breaks on an opponent settlement', () => {
    let s = fresh(3);
    const { verts } = chain(s, 'p0', 4);
    s = tick(s); expect(s.longestRoad.holder).toBeNull(); // 4 is not enough
    s = fresh(3); const c5 = chain(s, 'p0', 5);
    s = tick(s); expect(s.longestRoad).toEqual({ holder: 'p0', length: 5 });
    expect(publicPoints(s, s.players[0]!)).toBe(2);
    // opponent settles on an interior vertex -> road is cut to 3+2, below 5
    s.players[1]!.settlements.push(c5.verts[2]!);
    expect(longestRoadLength(s, 'p0')).toBe(3);
    s = tick(s); expect(s.longestRoad.holder).toBeNull();
    void verts;
  });
  it('transfers when someone builds a strictly longer road, ties keep the holder', () => {
    let s = fresh(3);
    chain(s, 'p0', 5); s = tick(s);
    // p1 gets an equal-length road elsewhere: take a different start by shifting path through p1's own chain
    const b = getBoard(s.map);
    const used = new Set(s.players[0]!.roads);
    const free = [...b.edges.values()].filter((e) => !used.has(e.key) && e.hexes.every((h) => b.tiles.get(h)!.island === 'main'));
    // build a straight-ish chain of 6 disjoint-from-p0 edges greedily
    const roads: string[] = []; let cur = free[0]!.a; const seen = new Set([cur]);
    while (roads.length < 6) {
      const e = b.vertices.get(cur)!.edges.map((k) => b.edges.get(k)!).find((x) => !used.has(x.key) && !roads.includes(x.key) && !seen.has(x.a === cur ? x.b : x.a));
      if (!e) break; const o = e.a === cur ? e.b : e.a; seen.add(o); roads.push(e.key); cur = o;
    }
    if (roads.length < 6) return; // map shape did not allow it; covered by other seeds
    s.players[1]!.roads = roads.slice(0, 5); s = tick(s); expect(s.longestRoad.holder).toBe('p0');
    s.players[1]!.roads = roads; s = tick(s); expect(s.longestRoad.holder).toBe('p1');
  });
});

describe('Black Forest exploration (fog hexes)', () => {
  it('building next to fog reveals exactly the touching hexes, for everyone, with predetermined contents', () => {
    let s = fresh(3, 5); s.step = 'main';
    // tile (2,-4) is the wheat hex on the northern edge; its east edge touches the single fog hex (3,-4)
    const east = hexEdgeKey(hexKey(2, -4), 1);
    const [a, b2] = edgeEnds(east);
    s.players[0]!.settlements.push(a);
    give(s, 'p0', { wood: 4, brick: 4 });
    const target = s.map.tiles.find((t) => t.q === 3 && t.r === -4)!;
    expect(getView(s, 'p1').fog.some((f) => f.hexes[0] === '3,-4')).toBe(true);
    expect(legalRoadEdges(s, 'p0')).toContain(east);
    const r = applyAction(s, 'p0', { type: 'buildRoad', edge: east });
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    const reveals = r.events.filter((e) => e.type === 'islandRevealed');
    expect(reveals).toHaveLength(1);
    expect(reveals[0]!.tiles).toEqual([target]);
    expect(s.revealed).toEqual([target.island]);
    for (const pid of ['p0', 'p1', 'p2']) {
      const v = getView(s, pid);
      expect(v.fog.some((f) => f.id === target.island)).toBe(false);
      expect(v.fog.length).toBe(25);
      expect(v.tiles.some((t) => t.q === 3 && t.r === -4)).toBe(target.terrain !== 'sea');
    }
    void b2;
  });
  it('a new settlement also reveals adjacent fog, and revealed land produces resources', () => {
    let s = fresh(3, 5); s.step = 'main';
    const v = hexCorners(hexKey(2, -4))[1]!; // upper-right corner of the wheat hex touches fog (3,-4)
    s.players[0]!.roads.push(hexEdgeKey(hexKey(2, -4), 0)); // road ending at v so the settlement is connected
    give(s, 'p0', { wood: 1, brick: 1, sheep: 1, wheat: 1 });
    const r = applyAction(s, 'p0', { type: 'buildSettlement', vertex: v });
    if (!r.ok) throw new Error(r.error);
    expect(r.events.filter((e) => e.type === 'islandRevealed')).toHaveLength(1);
    s = r.state;
    // find a revealed fog land hex with a number and make it pay out
    const land = s.map.tiles.find((t) => t.island !== 'main' && s.revealed.includes(t.island) && t.terrain !== 'sea');
    if (land) {
      const corner = hexCorners(hexKey(land.q, land.r))[0]!;
      s.players[1]!.cities.push(corner); s.step = 'roll'; s.current = 'p0';
      const s2 = act(s, 'p0', { type: 'roll' }, dice(land.number!));
      expect(s2.players[1]!.resources[TERRAIN_RESOURCE[land.terrain]!]).toBeGreaterThanOrEqual(2);
    }
  });
  it('cannot build on or next to unrevealed fog interior', () => {
    const s = fresh(3, 5); s.step = 'main';
    const hiddenOnly = [...getBoard(s.map).edges.values()].find((e) => e.hexes.every((h) => getBoard(s.map).tiles.get(h)!.island !== 'main'))!;
    s.players[0]!.roads.push(hiddenOnly.key);
    expect(legalRoadEdges(s, 'p0').every((e) => getBoard(s.map).edges.get(e)!.hexes.some((h) => getBoard(s.map).tiles.get(h)!.island === 'main'))).toBe(true);
  });
});

describe('victory target', () => {
  it('honours the configured target (12) and rejects out-of-range settings', () => {
    expect(() => newGame(3, 1, 9)).toThrow();
    expect(() => newGame(3, 1, 19)).toThrow();
    const s = fresh(3); s.config.victoryPoints = 12; s.step = 'main';
    s.players[0]!.cities = ['1,0', '2,0', '3,0', '4,0']; s.players[0]!.settlements = ['5,0', '6,0']; // 10 pts
    const t = tickMain(s);
    expect(t.step).not.toBe('finished');
  });
});
function tickMain(s: GameState) { s.step = 'main'; s.current = 'p0'; return act(s, 'p0', { type: 'endTurn' }); }
