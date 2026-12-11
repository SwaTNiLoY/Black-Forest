import type { GameEvent, PlayerColor, Resource, ResourceHand } from '@bf/shared';
import { RESOURCES } from '@bf/shared';

export const RES_NAME: Record<Resource, string> = { wood: 'Wood', brick: 'Brick', sheep: 'Sheep', wheat: 'Wheat', ore: 'Ore' };
export const handText = (h: Partial<ResourceHand>) => RESOURCES.filter((r) => (h[r] ?? 0) > 0).map((r) => `${h[r]} ${RES_NAME[r].toLowerCase()}`).join(', ') || 'nothing';
export const DEV_NAME: Record<string, string> = { knight: 'Knight', roadBuilding: 'Road Building', yearOfPlenty: 'Year of Plenty', monopoly: 'Monopoly', victoryPoint: 'Victory Point' };
export const DEV_TEXT: Record<string, string> = {
  knight: 'Move the robber and steal a card.', roadBuilding: 'Build two roads for free.',
  yearOfPlenty: 'Take any two resources from the bank.', monopoly: 'Take every card of one resource from all players.', victoryPoint: '+1 hidden victory point.',
};
export const COLOR_HEX: Record<PlayerColor, string> = {
  red: '#d9453b', blue: '#3f7be0', orange: '#ee8a2a', white: '#f1eee4', green: '#4fb060', purple: '#9757d6', yellow: '#e8cc3a', black: '#2b2b33',
};

/** Human readable log line. `name` resolves a player id. */
export function describe(ev: GameEvent, name: (id: string) => string): string | null {
  const e = ev as Record<string, any>;
  switch (ev.type) {
    case 'gameStart': return 'The game begins. Place your first settlement.';
    case 'setupDone': return 'Setup complete — the game is on!';
    case 'roll': return `${name(e.player)} rolled ${e.dice[0]} + ${e.dice[1]} = ${e.sum}`;
    case 'produce': {
      const parts = Object.entries(e.gains as Record<string, ResourceHand>).map(([pid, h]) => `${name(pid)} gets ${handText(h)}`);
      const sh = (e.shortage as Resource[]).length ? ` (bank out of ${(e.shortage as Resource[]).join(', ')})` : '';
      return parts.length ? parts.join('; ') + sh : e.sum ? `No one collects anything${sh}` : null;
    }
    case 'buildRoad': return `${name(e.player)} built a road`;
    case 'buildSettlement': return `${name(e.player)} built a settlement`;
    case 'buildCity': return `${name(e.player)} upgraded to a city`;
    case 'buyDevCard': return `${name(e.player)} bought a development card${e.card ? ` (${DEV_NAME[e.card]})` : ''}`;
    case 'playKnight': return `${name(e.player)} played a Knight (${e.knights} played)`;
    case 'playRoadBuilding': return `${name(e.player)} played Road Building`;
    case 'playYearOfPlenty': return `${name(e.player)} played Year of Plenty: ${handText(e.resources)}`;
    case 'playMonopoly': return `${name(e.player)} played Monopoly on ${e.resource} and took ${e.amount}`;
    case 'robber': return `${name(e.player)} moved the robber`;
    case 'steal': return e.none ? `${name(e.thief)} tried to steal from ${name(e.victim)}, who had nothing` : `${name(e.thief)} stole ${e.resource ? `1 ${e.resource}` : 'a card'} from ${name(e.victim)}`;
    case 'mustDiscard': return `Players with more than 7 cards must discard half: ${Object.keys(e.players).map(name).join(', ')}`;
    case 'discard': return `${name(e.player)} discarded ${e.count} cards`;
    case 'bankTrade': return `${name(e.player)} traded ${e.ratio * e.times} ${e.give} for ${e.times} ${e.get} (${e.ratio}:1)`;
    case 'offerTrade': return `${name(e.trade.from)} offers ${handText(e.trade.give)} for ${handText(e.trade.get)}`;
    case 'trade': return `${name(e.from)} traded ${handText(e.give)} with ${name(e.with)} for ${handText(e.get)}`;
    case 'rejectTrade': return `${name(e.player)} declined the trade`;
    case 'tradeClosed': return e.reason === 'rejected' ? 'Everyone declined the trade' : 'The trade was withdrawn';
    case 'islandRevealed': return `${name(e.by)} discovered a new island!`;
    case 'longestRoad': return e.holder ? `${name(e.holder)} now has the Longest Road (${e.length})` : 'Nobody holds the Longest Road any more';
    case 'largestArmy': return `${name(e.holder)} now has the Largest Army`;
    case 'turn': return `${name(e.player)}'s turn`;
    case 'timeout': return `${name(e.player)} ran out of time — a bot played for them`;
    case 'gameOver': return `${name(e.winner)} wins the game!`;
    default: return null;
  }
}
