export const RESOURCES = ['wood', 'brick', 'sheep', 'wheat', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
export type ResourceHand = Record<Resource, number>;

export type TerrainType = 'forest' | 'hills' | 'pasture' | 'fields' | 'mountains' | 'desert' | 'sea';
export const TERRAIN_RESOURCE: Record<TerrainType, Resource | null> = {
  forest: 'wood', hills: 'brick', pasture: 'sheep', fields: 'wheat', mountains: 'ore', desert: null, sea: null,
};
export const RESOURCE_TERRAIN: Record<Resource, TerrainType> = {
  wood: 'forest', brick: 'hills', sheep: 'pasture', wheat: 'fields', ore: 'mountains',
};

export type HexKey = string; // "q,r"
export type PortType = Resource | 'generic';

export interface Tile {
  q: number;
  r: number;
  terrain: TerrainType;
  number: number | null;
  /** 'main', 'strait' (sea lanes, always visible) or a hidden island id like 'i1' */
  island: string;
}
export interface Port { id: string; edge: string; type: PortType; island: string }
export interface IslandInfo {
  id: string;
  hidden: boolean;
  /** sea-lane edges that may be built as roads to reach this island */
  bridgeEdges: string[];
  /** cloud cover: island tiles plus decoy sea hexes around them */
  fogHexes: HexKey[];
}
/** Full server-side map. NEVER sent to clients as-is. */
export interface MapData {
  tiles: Tile[];
  islands: IslandInfo[];
  ports: Port[];
  startRobber: HexKey;
}

export type DevCardType = 'knight' | 'roadBuilding' | 'yearOfPlenty' | 'monopoly' | 'victoryPoint';
export interface DevCard { type: DevCardType; boughtTurn: number }

export const PLAYER_COLORS = ['red', 'blue', 'orange', 'white', 'green', 'purple', 'yellow', 'black'] as const;
export type PlayerColor = (typeof PLAYER_COLORS)[number];

export interface GameConfig {
  playerCount: number;
  victoryPoints: number;
  mapSeed: number;
  turnTimerSec: number | null;
  /** players holding MORE than this many cards must discard half when a 7 is rolled */
  discardLimit: number;
  /** uncovering a land hex gives the builder one card of that hex's resource */
  discoveryBonus: boolean;
  /** dice come from a shuffled bag of all 36 combinations instead of pure chance */
  balancedDice: boolean;
  /** players may trade with each other (the bank is always available) */
  playerTrading: boolean;
  /** clients are not told how many cards the bank holds */
  hideBank: boolean;
  /** clients are not told how many cards opponents hold */
  hideHandCounts: boolean;
  supply: { resource: number; knight: number; roadBuilding: number; yearOfPlenty: number; monopoly: number; victoryPoint: number };
}

export interface PlayerState {
  id: string;
  name: string;
  color: PlayerColor;
  seat: number;
  resources: ResourceHand;
  devCards: DevCard[];
  playedKnights: number;
  roads: string[];
  settlements: string[];
  cities: string[];
}

export type Step =
  | 'setupSettlement' | 'setupRoad' | 'roll' | 'discard' | 'robber' | 'main' | 'roadBuilding' | 'finished';

export interface TradeOffer {
  id: string;
  from: string;
  to: string[] | null;
  /** what the proposer gives */
  give: ResourceHand;
  /** specific cards the proposer asks for */
  get: ResourceHand;
  /** extra cards of the responder's choice (the "?" card) */
  getAny: number;
  rejectedBy: string[];
  /** responders who said yes; `pick` is what they chose to give for the "?" cards */
  accepted: Array<{ id: string; pick: ResourceHand }>;
  /** counter-offers: `give` is what the responder gives, `get` what they want in return */
  counters: Array<{ from: string; give: ResourceHand; get: ResourceHand }>;
}

export interface GameState {
  version: number;
  id: string;
  config: GameConfig;
  map: MapData; // shared by reference between clones (immutable)
  revealed: string[];
  players: PlayerState[];
  order: string[];
  setup: { index: number; seq: string[]; lastSettlement: string | null };
  current: string;
  step: Step;
  turnNumber: number;
  dice: [number, number] | null;
  robber: HexKey;
  bank: ResourceHand;
  devDeck: DevCardType[];
  devPlayedThisTurn: boolean;
  /** development cards that have been played (they leave the game; they never return to the bank) */
  devPlayed: DevCardType[];
  /** remaining dice outcomes when balancedDice is on */
  diceBag: number[];
  freeRoads: number;
  discard: Record<string, number>;
  trade: TradeOffer | null;
  nextId: number;
  longestRoad: { holder: string | null; length: number };
  largestArmy: { holder: string | null };
  winner: string | null;
  rng: number;
}

export type Action =
  | { type: 'setupSettlement'; vertex: string }
  | { type: 'setupRoad'; edge: string }
  | { type: 'roll' }
  | { type: 'discard'; resources: Partial<ResourceHand> }
  | { type: 'moveRobber'; hex: HexKey; victim?: string }
  | { type: 'buildRoad'; edge: string }
  | { type: 'buildSettlement'; vertex: string }
  | { type: 'buildCity'; vertex: string }
  | { type: 'buyDevCard' }
  | { type: 'playKnight'; hex: HexKey; victim?: string }
  | { type: 'playRoadBuilding' }
  | { type: 'finishRoadBuilding' }
  | { type: 'playYearOfPlenty'; resources: [Resource, Resource] }
  | { type: 'playMonopoly'; resource: Resource }
  /** either one resource for another (`times` units), or any mix of cards on both sides */
  | { type: 'bankTrade'; give: Resource; get: Resource; times?: number }
  | { type: 'bankTrade'; give: Partial<ResourceHand>; get: Partial<ResourceHand> }
  | { type: 'offerTrade'; give: Partial<ResourceHand>; get: Partial<ResourceHand>; getAny?: number; to?: string[] }
  | { type: 'acceptTrade'; tradeId: string; pick?: Partial<ResourceHand> }
  | { type: 'rejectTrade'; tradeId: string }
  | { type: 'counterTrade'; tradeId: string; give: Partial<ResourceHand>; get: Partial<ResourceHand> }
  | { type: 'confirmTrade'; tradeId: string; with: string }
  | { type: 'acceptCounter'; tradeId: string; from: string }
  | { type: 'cancelTrade' }
  | { type: 'endTurn' };

export interface GameEvent {
  type: string;
  [k: string]: unknown;
  /** details visible only to listed players; merged in by redactEvent */
  _private?: { to: string[]; data: Record<string, unknown> };
}

export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: string };

export type Rand = () => number;
