import { applyAction, chooseBotAction, createGame, getBoard, mulberry32, type Action, type GameState, type Rand, type Resource } from '../src';
import { RESOURCES } from '../src';

export const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
export const newGame = (n = 3, seed = 7, vp = 10) => createGame({ id: 'g', players: ids(n), mapSeed: seed, shufflePlayers: false, victoryPoints: vp });

/** A clean main-phase game with no buildings, p0 to roll. */
export function fresh(n = 3, seed = 7): GameState {
  const s = newGame(n, seed);
  s.step = 'roll'; s.turnNumber = 1; s.current = 'p0';
  return s;
}
export const act = (s: GameState, pid: string, a: Action, rand?: Rand): GameState => {
  const r = applyAction(s, pid, a, rand);
  if (!r.ok) throw new Error(`${a.type} rejected: ${r.error}`);
  return r.state;
};
export const rejected = (s: GameState, pid: string, a: Action, rand?: Rand): string => {
  const r = applyAction(s, pid, a, rand);
  if (r.ok) throw new Error(`${a.type} should have been rejected`);
  return r.error;
};
/** rand() sequence that makes two dice sum to `sum`, then a fixed fallback. */
export function dice(sum: number, after: number[] = []): Rand {
  const d1 = Math.min(6, sum - 1), d2 = sum - d1;
  const seq = [(d1 - 1) / 6 + 0.01, (d2 - 1) / 6 + 0.01, ...after];
  let i = 0;
  return () => (i < seq.length ? seq[i++]! : 0.0);
}
export function give(s: GameState, pid: string, h: Partial<Record<Resource, number>>) {
  const p = s.players.find((x) => x.id === pid)!;
  for (const r of RESOURCES) { const n = h[r] ?? 0; p.resources[r] += n; s.bank[r] -= n; }
}
export const MAIN_NUMBERED = (s: GameState) => s.map.tiles.filter((t) => t.island === 'main' && t.number);
export const key = (t: { q: number; r: number }) => `${t.q},${t.r}`;
export { getBoard };

export function playOut(s0: GameState, maxActions = 20000, seed = 11) {
  const rnd = mulberry32(seed);
  let s = s0, n = 0;
  while (s.step !== 'finished' && n < maxActions) {
    const actor = s.step === 'discard' ? Object.keys(s.discard)[0]! : s.current;
    const a = chooseBotAction(s, actor, rnd);
    if (!a) throw new Error(`bot has no action at step ${s.step}`);
    const r = applyAction(s, actor, a);
    if (!r.ok) throw new Error(`bot action ${a.type} rejected: ${r.error}`);
    s = r.state; n++;
    if (n % 25 === 0) checkConservation(s);
  }
  checkConservation(s);
  return { s, n };
}
export function checkConservation(s: GameState) {
  // every development card is either in the deck, in a hand, or already played — never duplicated or returned
  const sup = s.config.supply, total = sup.knight + sup.roadBuilding + sup.yearOfPlenty + sup.monopoly + sup.victoryPoint;
  const inHands = s.players.reduce((a, p) => a + p.devCards.length, 0);
  if (s.devDeck.length + inHands + s.devPlayed.length !== total) throw new Error(`development cards not conserved: ${s.devDeck.length}+${inHands}+${s.devPlayed.length} != ${total}`);
  for (const r of RESOURCES) {
    const total = s.bank[r] + s.players.reduce((a, p) => a + p.resources[r], 0);
    if (total !== s.config.supply.resource) throw new Error(`resource ${r} not conserved: ${total}`);
    if (s.bank[r] < 0 || s.players.some((p) => p.resources[r] < 0)) throw new Error('negative inventory');
  }
}
