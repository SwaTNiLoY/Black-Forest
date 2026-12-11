import { describe, expect, it } from 'vitest';
import {
  applyAction, chooseBotAction, createGame, getView, legalCityVertices, legalRoadEdges, legalSettlementVertices, mulberry32, tradeRatios,
  viewLegalCities, viewLegalRoads, viewLegalSettlements, viewTradeRatios, type GameState,
} from '../src';
import { ids } from './helpers';

const sorted = (a: string[]) => [...a].sort();

describe('client-side legality (from the fog-filtered view) matches the engine', () => {
  for (const [n, seed] of [[2, 3], [4, 8], [8, 5]] as const) {
    it(`${n} players across a whole game`, () => {
      let s: GameState = createGame({ id: 'p', players: ids(n), mapSeed: seed });
      const rnd = mulberry32(seed + 100);
      let checks = 0, laneChecks = 0;
      for (let i = 0; i < 6000 && s.step !== 'finished'; i++) {
        const actor = s.step === 'discard' ? Object.keys(s.discard)[0]! : s.current;
        const v = getView(s, actor);
        const inSetupS = s.step === 'setupSettlement', inSetupR = s.step === 'setupRoad';
        if (inSetupS || s.step === 'main' || s.step === 'roadBuilding' || inSetupR) {
          expect(sorted(viewLegalSettlements(v))).toEqual(sorted(legalSettlementVertices(s, actor)));
          expect(sorted(viewLegalRoads(v))).toEqual(sorted(legalRoadEdges(s, actor)));
          expect(sorted(viewLegalCities(v))).toEqual(sorted(legalCityVertices(s, actor)));
          expect(viewTradeRatios(v)).toEqual(tradeRatios(s, actor));
          checks++;
          if (s.revealed.length) laneChecks++;
        }
        const a = chooseBotAction(s, actor, rnd)!;
        const r = applyAction(s, actor, a);
        if (!r.ok) throw new Error(r.error);
        s = r.state;
      }
      expect(checks).toBeGreaterThan(50);
      void laneChecks;
    });
  }
});
