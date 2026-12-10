import { describe, expect, it } from 'vitest';
import { createGame, getView } from '../src';
import { ids, playOut } from './helpers';

describe('full games played by bots', () => {
  for (const [n, seed] of [[2, 1], [3, 2], [4, 3], [6, 4], [8, 5], [8, 6]] as const) {
    it(`${n} players (map seed ${seed}) finish a complete game with conserved resources`, () => {
      const s = createGame({ id: 'sim', players: ids(n), mapSeed: seed, victoryPoints: 10 });
      const { s: end, n: actions } = playOut(s, 60000, seed);
      expect(end.step, `not finished after ${actions} actions, turn ${end.turnNumber}`).toBe('finished');
      expect(end.winner).toBeTruthy();
      const v = getView(end, end.players[0]!.id);
      const win = v.players.find((p) => p.id === end.winner)!;
      expect(win.finalPoints!).toBeGreaterThanOrEqual(10);
    }, 120000);
  }
});
