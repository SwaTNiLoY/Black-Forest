import { Avatar } from '../ui/icons';
import { COLOR_HEX } from '../ui/format';
import type { PlayerColor } from '@bf/shared';

/** The grey pawn on a round plate (self-contained svg so it works outside the board). */
export function RobberAvatar({ size = 58 }: { size?: number }) {
  return (
    <svg viewBox="-24 -40 48 56" width={size} height={size * 1.15} aria-hidden className="robber-avatar">
      <defs><linearGradient id="rb-g" x1="0" x2="1"><stop offset="0" stopColor="#e2e2e2" /><stop offset=".55" stopColor="#b0b0b0" /><stop offset="1" stopColor="#868686" /></linearGradient></defs>
      <ellipse cx="0" cy="12" rx="17" ry="4.5" fill="#000" opacity=".25" />
      <g transform="translate(0 10) scale(1.35)"><path d="M-11 0Q-11-8-6-12Q-9-14-6-19A8 8 0 1 1 6-19Q9-14 6-12Q11-8 11 0Z" fill="url(#rb-g)" stroke="#5f5f5f" strokeWidth="1.5" strokeLinejoin="round" /><ellipse cx="-3" cy="-23" rx="2.2" ry="3" fill="#fff" opacity=".5" /></g>
    </svg>
  );
}

/** Shown while the robber has to be moved (after a 7 or a Knight). */
export function RobberPrompt({ mine, who, knight }: { mine: boolean; who: string; knight?: boolean }) {
  return (
    <div className="robber-panel prompt" role="status">
      <div className="rp-head"><RobberAvatar /><div><h3>The Robber</h3><p>{mine ? (knight ? 'Play your Knight: choose a hex for the robber' : 'Choose a hex to move the robber to') : `${who} is moving the robber…`}</p></div></div>
    </div>
  );
}

export interface Victim { id: string; name: string; color: PlayerColor; bot: boolean; count: number }
/** Choose whom to steal one random card from (or just confirm the move when nobody is there). */
export function StealPanel({ victims, selected, onSelect, onConfirm, onCancel }: { victims: Victim[]; selected: string | null; onSelect: (id: string) => void; onConfirm: () => void; onCancel: () => void }) {
  const need = victims.length > 1;
  const ready = !need || !!selected;
  return (
    <div className="robber-panel steal" role="group" aria-label="Move the robber">
      <div className="rp-head">
        <RobberAvatar />
        <div>
          <h3>The Robber</h3>
          <p>{victims.length === 0 ? 'Nobody to steal from here' : need ? 'Choose a player to steal 1 random card' : `Steal 1 random card from ${victims[0]!.name}`}</p>
        </div>
        <button className="rp-x" onClick={onCancel} aria-label="Choose another hex" title="Choose another hex">✕</button>
      </div>
      <div className="rp-body">
        <div className="rp-victims">
          {victims.map((v) => (
            <button key={v.id} className={`rp-v ${selected === v.id || !need ? 'sel' : ''}`} onClick={() => onSelect(v.id)} data-victim={v.id}>
              <span className="avwrap"><Avatar color={COLOR_HEX[v.color]} bot={v.bot} size={54} /><span className="rp-badge">{v.count < 0 ? '?' : v.count}</span></span>
              <span className="rp-name">{v.name}</span>
            </button>
          ))}
        </div>
        <button className="rp-ok" disabled={!ready} onClick={onConfirm} aria-label="Confirm" data-robber-ok>✓</button>
      </div>
    </div>
  );
}
