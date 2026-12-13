import { hiddenPoints, isIslandRevealed, longestRoadLength, publicPoints, totalPoints } from './engine';
import { handTotal } from './hands';
import type { DevCard, GameConfig, HexKey, PlayerColor, Port, ResourceHand, Step, Tile, TradeOffer } from './types';
import type { GameState } from './types';

export interface PublicPlayer {
  id: string; name: string; color: PlayerColor; seat: number;
  resourceCount: number; devCardCount: number; playedKnights: number;
  roads: string[]; settlements: string[]; cities: string[];
  points: number; roadLength: number; hasLongestRoad: boolean; hasLargestArmy: boolean;
  /** only filled in when the game is over */
  finalPoints?: number; revealedVictoryCards?: number;
}
export interface FogView { id: string; hexes: HexKey[]; bridgeEdges: string[] }

/** Everything one client may know. Hidden-island terrain, numbers and ports are NOT included. */
export interface GameView {
  you: string; version: number; id: string; config: GameConfig;
  tiles: Tile[]; ports: Port[]; fog: FogView[];
  /** every sea-lane edge (hidden or already explored); lanes are buildable like normal road edges */
  lanes: string[];
  players: PublicPlayer[]; order: string[];
  current: string; step: Step; turnNumber: number; dice: [number, number] | null; robber: HexKey;
  /** with the "hide bank" option these are placeholders (99) and the UI shows "?" */
  bankCounts: ResourceHand; devDeckCount: number;
  yourResources: ResourceHand; yourDevCards: DevCard[]; yourPoints: number; yourHiddenPoints: number;
  discard: Record<string, number>; trade: TradeOffer | null; freeRoads: number;
  longestRoad: { holder: string | null; length: number }; largestArmy: { holder: string | null };
  winner: string | null; devPlayedThisTurn: boolean;
}

export function getView(s: GameState, viewer: string): GameView {
  const me = s.players.find((p) => p.id === viewer);
  const done = s.step === 'finished';
  return {
    you: viewer, version: s.version, id: s.id, config: s.config,
    tiles: s.map.tiles.filter((t) => t.terrain !== 'sea' && isIslandRevealed(s, t.island)),
    ports: s.map.ports.filter((p) => isIslandRevealed(s, p.island)),
    lanes: s.map.islands.flatMap((i) => i.bridgeEdges),
    fog: s.map.islands.filter((i) => i.hidden && !s.revealed.includes(i.id)).map((i) => ({ id: i.id, hexes: i.fogHexes, bridgeEdges: i.bridgeEdges })),
    players: s.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, seat: p.seat,
      resourceCount: s.config.hideHandCounts && p.id !== viewer ? -1 : handTotal(p.resources), devCardCount: s.config.hideHandCounts && p.id !== viewer ? -1 : p.devCards.length, playedKnights: p.playedKnights,
      roads: p.roads, settlements: p.settlements, cities: p.cities,
      points: publicPoints(s, p), roadLength: longestRoadLength(s, p.id), hasLongestRoad: s.longestRoad.holder === p.id, hasLargestArmy: s.largestArmy.holder === p.id,
      ...(done ? { finalPoints: totalPoints(s, p), revealedVictoryCards: hiddenPoints(p) } : {}),
    })),
    order: s.order, current: s.current, step: s.step, turnNumber: s.turnNumber, dice: s.dice, robber: s.robber,
    bankCounts: s.config.hideBank ? { wood: 99, brick: 99, sheep: 99, wheat: 99, ore: 99 } : s.bank, devDeckCount: s.config.hideBank ? 99 : s.devDeck.length,
    yourResources: me ? me.resources : { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 },
    yourDevCards: me ? me.devCards : [], yourPoints: me ? totalPoints(s, me) : 0, yourHiddenPoints: me ? hiddenPoints(me) : 0,
    discard: s.discard, trade: s.trade, freeRoads: s.freeRoads,
    longestRoad: s.longestRoad, largestArmy: s.largestArmy, winner: s.winner, devPlayedThisTurn: s.devPlayedThisTurn,
  };
}
