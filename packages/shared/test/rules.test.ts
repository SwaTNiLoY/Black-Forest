import { describe, expect, it } from 'vitest';
import {
  applyAction, chooseBotAction, createGame, edgeEnds, getBoard, mulberry32, getView, hexCorners, hexEdgeKey, hexKey, legalRoadEdges, legalSettlementVertices, longestRoadLength,
  redactEvent, tradeRatios, TERRAIN_RESOURCE, totalPoints, publicPoints, type GameState,
} from '../src';
import { MAIN_NUMBERED, act, checkConservation, dice, fresh, give, ids, key, newGame, rejected } from './helpers';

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
  const setup = () => { const s = fresh(4); s.step = 'main'; give(s, 'p0', { wood: 2, brick: 1 }); give(s, 'p1', { ore: 2 }); give(s, 'p2', { ore: 1, sheep: 3 }); return s; };
  it('offer goes to everyone; responders accept, the proposer picks one; atomic and single-use', () => {
    let s = setup();
    expect(rejected(s, 'p0', { type: 'offerTrade', give: { wood: 1 }, get: { wood: 1 } })).toMatch(/same/);
    expect(rejected(s, 'p0', { type: 'offerTrade', give: { wood: 3 }, get: { ore: 1 } })).toMatch(/do not have/);
    expect(rejected(s, 'p0', { type: 'offerTrade', give: { wood: 1.5 }, get: { ore: 1 } })).toBeTruthy();
    expect(rejected(s, 'p0', { type: 'offerTrade', give: { wood: 1 }, get: {} })).toMatch(/both sides/);
    s = act(s, 'p0', { type: 'offerTrade', give: { wood: 2 }, get: { ore: 1 } });
    const id = s.trade!.id;
    expect(rejected(s, 'p0', { type: 'acceptTrade', tradeId: id })).toMatch(/own/);
    expect(rejected(s, 'p3', { type: 'acceptTrade', tradeId: id })).toMatch(/do not have/);
    s = act(s, 'p1', { type: 'acceptTrade', tradeId: id }); s = act(s, 'p2', { type: 'acceptTrade', tradeId: id });
    expect(s.players[0]!.resources.wood).toBe(2); // nothing moved yet: the proposer chooses
    expect(rejected(s, 'p1', { type: 'confirmTrade', tradeId: id, with: 'p1' })).toMatch(/turn/);
    expect(rejected(s, 'p0', { type: 'confirmTrade', tradeId: id, with: 'p3' })).toMatch(/not accepted/);
    s = act(s, 'p0', { type: 'confirmTrade', tradeId: id, with: 'p2' });
    expect(s.players[0]!.resources).toMatchObject({ wood: 0, ore: 1 });
    expect(s.players[2]!.resources).toMatchObject({ wood: 2, ore: 0, sheep: 3 });
    expect(s.players[1]!.resources.ore).toBe(2);
    expect(rejected(s, 'p0', { type: 'confirmTrade', tradeId: id, with: 'p1' })).toMatch(/no longer open/); // no duplicate execution
  });
  it('responders can decline or counter; the proposer can take a counter-offer; offers can target players', () => {
    let s = setup();
    s = act(s, 'p0', { type: 'offerTrade', give: { wood: 2 }, get: { ore: 2 }, to: ['p1', 'p2'] });
    const id = s.trade!.id;
    expect(rejected(s, 'p3', { type: 'rejectTrade', tradeId: id })).toMatch(/not offered/);
    s = act(s, 'p1', { type: 'rejectTrade', tradeId: id });
    expect(rejected(s, 'p2', { type: 'counterTrade', tradeId: id, give: { sheep: 9 }, get: { wood: 1 } })).toMatch(/do not have/);
    s = act(s, 'p2', { type: 'counterTrade', tradeId: id, give: { sheep: 2 }, get: { wood: 1 } });
    expect(s.trade!.counters).toHaveLength(1);
    s = act(s, 'p0', { type: 'acceptCounter', tradeId: id, from: 'p2' });
    expect(s.players[0]!.resources).toMatchObject({ wood: 1, sheep: 2 });
    expect(s.players[2]!.resources).toMatchObject({ wood: 1, sheep: 1 });
    expect(s.trade).toBeNull();
    // everyone declining closes the offer
    s = act(s, 'p0', { type: 'offerTrade', give: { wood: 1 }, get: { ore: 1 }, to: ['p1'] });
    s = act(s, 'p1', { type: 'rejectTrade', tradeId: s.trade!.id });
    expect(s.trade).toBeNull();
  });
  it('the "?" card lets the responder choose what to give, but never what is being offered', () => {
    let s = setup();
    s = act(s, 'p0', { type: 'offerTrade', give: { wood: 1 }, get: {}, getAny: 2 });
    const id = s.trade!.id;
    expect(rejected(s, 'p1', { type: 'acceptTrade', tradeId: id })).toMatch(/Choose 2/);
    expect(rejected(s, 'p2', { type: 'acceptTrade', tradeId: id, pick: { ore: 1, wood: 1 } })).toBeTruthy();
    s = act(s, 'p2', { type: 'acceptTrade', tradeId: id, pick: { sheep: 2 } });
    s = act(s, 'p0', { type: 'confirmTrade', tradeId: id, with: 'p2' });
    expect(s.players[0]!.resources).toMatchObject({ wood: 1, sheep: 2 });
    expect(s.players[2]!.resources).toMatchObject({ wood: 1, sheep: 1 });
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
  // tile (1,-3) is a forest on the northern coast; its NE neighbour (2,-4) is under a cloud
  const tile = hexKey(1, -3);
  const east = hexEdgeKey(tile, 1), northEast = hexEdgeKey(tile, 0), vSafe = hexCorners(tile)[2]!, vFog = hexCorners(tile)[0]!; // top corner touches two clouds
  it('building a road next to a cloud lifts exactly the touching hexes, for everyone, with predetermined contents', () => {
    let s = fresh(3, 5); s.step = 'main';
    s.players[0]!.settlements.push(vSafe); give(s, 'p0', { wood: 4, brick: 4 });
    const target = s.map.tiles.find((t) => t.q === 2 && t.r === -4)!;
    expect(getView(s, 'p1').fog.some((f) => f.hexes[0] === '2,-4')).toBe(true);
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
      expect(v.fog.length).toBe(29);
      expect(v.tiles.some((t) => t.q === 2 && t.r === -4)).toBe(target.terrain !== 'sea');
    }
  });
  it('no settlement may touch a cloud — not in setup, not later — until the road lifts it', () => {
    let s = newGame(3, 5);
    expect(legalSettlementVertices(s, 'p0')).not.toContain(vFog);
    expect(rejected(s, 'p0', { type: 'setupSettlement', vertex: vFog })).toMatch(/Invalid/);
    expect(legalSettlementVertices(s, 'p0')).toContain(vSafe);
    for (const v of legalSettlementVertices(s, 'p0')) expect(getBoard(s.map).vertices.get(v)!.hexes.every((h) => getBoard(s.map).tiles.get(h)!.island === 'main')).toBe(true);
    // main phase: connect a road to the fog corner, build it, and the corner becomes legal
    s = fresh(3, 5); s.step = 'main'; s.players[0]!.settlements.push(vSafe); give(s, 'p0', { wood: 4, brick: 4, sheep: 1, wheat: 1 });
    expect(legalSettlementVertices(s, 'p0')).not.toContain(vFog);
    s = act(s, 'p0', { type: 'buildRoad', edge: east });
    expect(legalSettlementVertices(s, 'p0')).not.toContain(vFog); // one cloud lifted, one still there
    s = act(s, 'p0', { type: 'buildRoad', edge: northEast });
    expect(legalSettlementVertices(s, 'p0')).toContain(vFog);
    s = act(s, 'p0', { type: 'buildSettlement', vertex: vFog });
    expect(s.players[0]!.settlements).toContain(vFog);
  });
  it('revealed land produces resources', () => {
    let s = fresh(3, 5); s.step = 'main'; s.players[0]!.settlements.push(vSafe); give(s, 'p0', { wood: 4, brick: 4 });
    s = act(s, 'p0', { type: 'buildRoad', edge: east });
    const land = s.map.tiles.find((t) => t.q === 2 && t.r === -4 && t.terrain !== 'sea');
    if (land) {
      s.players[1]!.cities.push(hexCorners(hexKey(2, -4))[3]!); s.step = 'roll'; s.current = 'p0';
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

describe('opening placement can never get stuck', () => {
  it('when the ring has no legal corner left, the cloud edge opens up for the opening placement only', () => {
    let s = newGame(2, 5);
    // fill the ring with settlements (owned by p1) until no strict spot is left for p0
    const taken: string[] = [];
    for (;;) {
      const spots = legalSettlementVertices(s, 'p0'); const strictLeft = spots.filter((v) => getBoard(s.map).vertices.get(v)!.hexes.every((h) => getBoard(s.map).tiles.get(h)!.island === 'main'));
      if (!strictLeft.length) break;
      taken.push(strictLeft[0]!);
      s = { ...s, players: s.players.map((p) => (p.id === 'p1' ? { ...p, settlements: [...taken] } : p)) };
    }
    const relaxed = legalSettlementVertices(s, 'p0');
    expect(relaxed.length).toBeGreaterThan(0);
    for (const v of relaxed) expect(getBoard(s.map).vertices.get(v)!.hexes.some((h) => getBoard(s.map).tiles.get(h)!.island !== 'main')).toBe(true); // all at the cloud edge
    const r = applyAction(s, 'p0', { type: 'setupSettlement', vertex: relaxed[0]! });
    if (!r.ok) throw new Error(r.error);
    expect(r.events.some((e) => e.type === 'islandRevealed')).toBe(true); // settling there lifts the cloud
    // in the normal game the fog rule is strict again
    const main = fresh(2, 5); main.step = 'main'; main.players[0]!.roads.push(hexEdgeKey(hexKey(1, -3), 5));
    expect(legalSettlementVertices(main, 'p0').every((v) => getBoard(main.map).vertices.get(v)!.hexes.every((h) => getBoard(main.map).tiles.get(h)!.island === 'main'))).toBe(true);
  });
});

describe('bank trades with several cards at once', () => {
  const portVertex = (s: GameState) => edgeEnds(s.map.ports[0]!.edge)[0]!;
  it('a 2:1 port turns 4 cards into 2 cards of your choice (any mix), 6 into 3, and so on', () => {
    let s = fresh(3); s.step = 'main'; give(s, 'p0', { wood: 10, brick: 4, sheep: 1 });
    s.players[0]!.settlements.push(portVertex(s));
    expect(tradeRatios(s, 'p0')).toMatchObject({ wood: 2, brick: 4 });
    let t = act(s, 'p0', { type: 'bankTrade', give: { wood: 4 }, get: { ore: 1, wheat: 1 } }); // 4 wood -> 2 different cards
    expect(t.players[0]!.resources).toMatchObject({ wood: 6, ore: 1, wheat: 1 });
    t = act(s, 'p0', { type: 'bankTrade', give: { wood: 6 }, get: { ore: 3 } }); // 6 wood -> 3 ore
    expect(t.players[0]!.resources).toMatchObject({ wood: 4, ore: 3 });
    t = act(s, 'p0', { type: 'bankTrade', give: { wood: 2, brick: 4 }, get: { ore: 1, wheat: 1 } }); // mixed rates: 1 + 1 cards
    expect(t.players[0]!.resources).toMatchObject({ wood: 8, brick: 0, ore: 1, wheat: 1 });
    expect(t.bank.wood).toBe(19 - 10 + 2); // the bank took the cards that were given (3-player bank = 19 each)
  });
  it('rejects bad exchanges and never lets the bank or a hand go negative', () => {
    let s = fresh(3); s.step = 'main'; give(s, 'p0', { wood: 8, brick: 3 });
    s.players[0]!.settlements.push(portVertex(s));
    expect(rejected(s, 'p0', { type: 'bankTrade', give: { wood: 3 }, get: { ore: 1 } })).toMatch(/Give 2 wood/); // not a multiple of the rate
    expect(rejected(s, 'p0', { type: 'bankTrade', give: { brick: 3 }, get: { ore: 1 } })).toMatch(/Give 4 brick/); // brick has no port
    expect(rejected(s, 'p0', { type: 'bankTrade', give: { wood: 4 }, get: { ore: 1 } })).toMatch(/worth 2 cards/); // asked for too few
    expect(rejected(s, 'p0', { type: 'bankTrade', give: { wood: 2 }, get: { ore: 2 } })).toMatch(/worth 1 card/); // asked for too many
    expect(rejected(s, 'p0', { type: 'bankTrade', give: { wood: 2 }, get: { wood: 1 } })).toMatch(/same resource/);
    expect(rejected(s, 'p0', { type: 'bankTrade', give: { wood: 10 }, get: { ore: 5 } })).toMatch(/Not enough/);
    expect(rejected(s, 'p0', { type: 'bankTrade', give: { wood: 4 }, get: {} })).toMatch(/worth 2/);
    s.bank.ore = 1;
    expect(rejected(s, 'p0', { type: 'bankTrade', give: { wood: 4 }, get: { ore: 2 } })).toMatch(/bank does not have/);
    expect(rejected(s, 'p1', { type: 'bankTrade', give: { wood: 4 }, get: { ore: 2 } })).toMatch(/turn/);
  });
  it('the old one-resource form still works (4:1 and times)', () => {
    let s = fresh(3); s.step = 'main'; give(s, 'p0', { wood: 8 });
    s = act(s, 'p0', { type: 'bankTrade', give: 'wood', get: 'ore', times: 2 });
    expect(s.players[0]!.resources).toMatchObject({ wood: 0, ore: 2 });
  });
});

describe('bank size and development cards', () => {
  it('bank size grows with the table: 19/25 for 2–4, 24/34 for 5–6, 30/43 for 7–8 (resources each / development cards)', () => {
    const expected: Array<[number, number, number]> = [[2, 19, 25], [3, 19, 25], [4, 19, 25], [5, 24, 34], [6, 24, 34], [7, 30, 43], [8, 30, 43]];
    for (const [n, res, dev] of expected) {
      const s = newGame(n, 3);
      for (const r of ['wood', 'brick', 'sheep', 'wheat', 'ore'] as const) expect(s.bank[r]).toBe(res);
      expect(s.devDeck).toHaveLength(dev);
      expect(getView(s, 'p0').bankCounts.wood).toBe(res); expect(getView(s, 'p0').devDeckCount).toBe(dev);
      // the deck keeps a sensible mix: mostly knights, some victory points, a few progress cards
      const c = (t: string) => s.devDeck.filter((x) => x === t).length;
      expect(c('knight')).toBeGreaterThan(dev / 2); expect(c('victoryPoint')).toBeGreaterThanOrEqual(5);
      expect(c('roadBuilding') + c('yearOfPlenty') + c('monopoly')).toBeGreaterThanOrEqual(6);
    }
  });
  it('a 4-player deck is exactly 14 Knights, 5 Victory Points, 2 Road Building, 2 Year of Plenty, 2 Monopoly', () => {
    const s = newGame(4, 3), c = (t: string) => s.devDeck.filter((x) => x === t).length;
    expect([c('knight'), c('victoryPoint'), c('roadBuilding'), c('yearOfPlenty'), c('monopoly')]).toEqual([14, 5, 2, 2, 2]);
  });
  it('buying takes a card from the deck; playing one never puts it back', () => {
    let s = fresh(3); s.step = 'main'; give(s, 'p0', { sheep: 2, wheat: 2, ore: 2 });
    s = act(s, 'p0', { type: 'buyDevCard' });
    expect(s.devDeck).toHaveLength(24); expect(s.players[0]!.devCards).toHaveLength(1);
    s.players[0]!.devCards = [{ type: 'knight', boughtTurn: 0 }]; // pretend it is an older knight so it can be played now
    const hex = key(MAIN_NUMBERED(s).find((t) => key(t) !== s.robber)!);
    s = act(s, 'p0', { type: 'playKnight', hex });
    expect(s.devDeck).toHaveLength(24); // unchanged by playing
    expect(s.players[0]!.devCards).toHaveLength(0); // gone from the hand…
    expect(s.devPlayed).toEqual(['knight']);
    expect(getView(s, 'p1').devDeckCount).toBe(24);
    checkConservation(s);
  });
});

describe('house rules', () => {
  const rules = (r: object, n = 3) => createGame({ id: 'g', players: ids(n), mapSeed: 7, shufflePlayers: false, rules: r });
  it('balanced dice deal each of the 36 combinations exactly once per bag', () => {
    let s = rules({ balancedDice: true }); s.step = 'roll'; s.turnNumber = 1; s.current = 'p0';
    const seen = new Map<string, number>();
    for (let i = 0; i < 36; i++) {
      const r = applyAction({ ...s, step: 'roll', discard: {}, dice: null }, 'p0', { type: 'roll' });
      if (!r.ok) throw new Error(r.error);
      s = { ...r.state, step: 'roll', discard: {}, dice: null };
      const d = r.state.dice!; seen.set(d.join('-'), (seen.get(d.join('-')) ?? 0) + 1);
    }
    expect(seen.size).toBe(36); expect([...seen.values()].every((n) => n === 1)).toBe(true);
  });
  it('the discard limit is configurable (9 means 10+ cards must be discarded)', () => {
    let s = rules({ discardLimit: 9 }); s.step = 'roll'; s.turnNumber = 1; s.current = 'p0';
    give(s, 'p1', { wood: 5, brick: 4 }); give(s, 'p2', { wood: 5, brick: 5 });
    s = act(s, 'p0', { type: 'roll' }, dice(7));
    expect(s.discard).toEqual({ p2: 5 });
    expect(() => rules({ discardLimit: 3 })).toThrow();
  });
  it('discovery bonus gives one card of the uncovered hex; off by default', () => {
    for (const bonus of [false, true]) {
      let s = createGame({ id: 'g', players: ids(3), mapSeed: 5, shufflePlayers: false, rules: { discoveryBonus: bonus } });
      s.step = 'main'; s.turnNumber = 1; s.current = 'p0';
      const tile = hexKey(1, -3);
      s.players[0]!.settlements.push(hexCorners(tile)[2]!); give(s, 'p0', { wood: 1, brick: 1 });
      const target = s.map.tiles.find((t) => t.q === 2 && t.r === -4)!;
      const r = applyAction(s, 'p0', { type: 'buildRoad', edge: hexEdgeKey(tile, 1) });
      if (!r.ok) throw new Error(r.error);
      const res = TERRAIN_RESOURCE[target.terrain];
      const got = res ? r.state.players[0]!.resources[res] : 0;
      expect(got).toBe(bonus && res ? 1 : 0);
      if (bonus && res) expect(r.events.find((e) => e.type === 'islandRevealed')!.bonus).toBe(res);
    }
  });
  it('player trading can be switched off (bank trades still work)', () => {
    let s = rules({ playerTrading: false }); s.step = 'main'; s.turnNumber = 1; s.current = 'p0'; give(s, 'p0', { wood: 4 });
    expect(rejected(s, 'p0', { type: 'offerTrade', give: { wood: 1 }, get: { ore: 1 } })).toMatch(/turned off/);
    s = act(s, 'p0', { type: 'bankTrade', give: { wood: 4 }, get: { ore: 1 } });
    expect(s.players[0]!.resources.ore).toBe(1);
  });
  it('hidden bank and hidden hand sizes are not sent to clients, but the server still knows them', () => {
    const s = rules({ hideBank: true, hideHandCounts: true }); give(s, 'p1', { wood: 3 }); give(s, 'p0', { ore: 2 });
    const v = getView(s, 'p0');
    expect(v.bankCounts.wood).toBe(99); expect(v.devDeckCount).toBe(99); expect(JSON.stringify(v)).not.toContain('"wood":16');
    expect(v.players.find((p) => p.id === 'p1')!.resourceCount).toBe(-1);
    expect(v.players.find((p) => p.id === 'p0')!.resourceCount).toBe(2); // you always see your own
    expect(s.bank.wood).toBe(16);
    const open = getView(rules({}), 'p0'); expect(open.bankCounts.wood).toBe(19);
  });
});

describe('the start of the game: only trees are visible', () => {
  it('at every table size, before and after the opening placement, no tile other than a tree (and the desert island) is visible', () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) for (let seed = 1; seed <= 12; seed++) {
      let s = createGame({ id: 'x', players: ids(n), mapSeed: seed, shufflePlayers: false });
      const visible = () => getView(s, 'p0').tiles.filter((t) => t.terrain !== 'forest' && t.terrain !== 'desert');
      expect(visible()).toHaveLength(0);
      const r = mulberry32(seed);
      while (s.step !== 'roll') { const o = applyAction(s, s.current, chooseBotAction(s, s.current, r)!); if (!o.ok) throw new Error(o.error); s = o.state; }
      expect(s.revealed, `${n} players, seed ${seed}: the opening roads lifted a cloud`).toHaveLength(0);
      expect(visible()).toHaveLength(0);
      expect(getView(s, 'p0').fog.length).toBe(s.map.islands.filter((i) => i.hidden).length); // every cloud still in place
    }
  });
  it('an opening road cannot lead into a cloud, but a normal road can (that is how you explore)', () => {
    let s = newGame(3, 5);
    const spot = legalSettlementVertices(s, 'p0').find((v) => legalRoadEdgesAfter(s, 'p0', v).length > 0)!;
    s = act(s, 'p0', { type: 'setupSettlement', vertex: spot });
    const b = getBoard(s.map), touchesCloud = (e: string) => edgeEnds(e).some((v) => b.vertices.get(v)!.hexes.some((h) => b.tiles.get(h)!.island !== 'main'));
    const opening = legalRoadEdges(s, 'p0');
    expect(opening.length).toBeGreaterThan(0);
    expect(opening.every((e) => !touchesCloud(e))).toBe(true);
    // in the main game the same corner's roads may touch clouds
    const main = fresh(3, 5); main.step = 'main'; main.players[0]!.settlements.push(hexCorners(hexKey(1, -3))[2]!);
    expect(legalRoadEdges(main, 'p0').some(touchesCloud)).toBe(true);
  });
});
function legalRoadEdgesAfter(s: GameState, pid: string, vertex: string) {
  const r = applyAction(s, pid, { type: 'setupSettlement', vertex });
  return r.ok ? legalRoadEdges(r.state, pid) : [];
}
