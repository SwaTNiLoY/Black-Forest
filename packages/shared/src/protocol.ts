import type { GameEvent, PlayerColor } from './types';
import type { GameView } from './view';

export interface RoomSettings {
  maxPlayers: number;
  victoryPoints: number;
  turnTimerSec: number | null;
  isPublic: boolean;
  mapMode: 'random' | 'predefined';
  shuffleOrder: boolean;
  /** house rules */
  discardLimit: number;
  discoveryBonus: boolean;
  balancedDice: boolean;
  playerTrading: boolean;
  hideBank: boolean;
  hideHandCounts: boolean;
}
export interface LogEntry { seq: number; t: number; ev: GameEvent }
export interface LobbyView {
  code: string; hostId: string; you: string; settings: RoomSettings; inGame: boolean;
  members: Array<{ id: string; name: string; color: PlayerColor; ready: boolean; isBot: boolean; connected: boolean; isHost: boolean }>;
  canStart: boolean; startBlockedReason: string | null;
}
export interface GameEnvelope {
  view: GameView; connected: Record<string, boolean>; botControlled: Record<string, boolean>;
  /** seats that are bots from the start (shown with a robot avatar) */
  bots: Record<string, boolean>;
  deadline: number | null; serverTime: number; events: LogEntry[]; reset: boolean;
}
export interface ChatMessage { id: number; from: string; name: string; text: string; t: number }
