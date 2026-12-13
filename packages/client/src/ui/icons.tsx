import type { Resource } from '@bf/shared';
import type { ReactNode } from 'react';
import { shade } from '../board/art';
import { CARD_IMG, ICON_IMG } from './cardArt';
/** Resource emblem (round crop of the supplied card art). */
export function ResourceIcon({ r, size = 20 }: { r: Resource; size?: number }) {
  return <img src={ICON_IMG[r]} width={size} height={size} alt={r} draggable={false} className="res-ico" style={{ borderRadius: '50%', display: 'inline-block', verticalAlign: 'middle' }} />;
}

export const DevIcon = ({ type, size = 22 }: { type: string; size?: number }) => {
  const g: Record<string, string> = { knight: '⚔️', roadBuilding: '🛤️', yearOfPlenty: '🎁', monopoly: '👑', victoryPoint: '⭐' };
  return <span style={{ fontSize: size, lineHeight: 1 }} aria-hidden>{g[type] ?? '🂠'}</span>;
};

/* ===================================================================== cards, avatars & HUD icons */
export const CARD_COLORS: Record<Resource, [string, string, string]> = {
  wood: ['#52b455', '#34943c', '#1f6a28'], brick: ['#d9735a', '#b9533d', '#8a3622'], sheep: ['#bfe055', '#98c231', '#6f951c'],
  wheat: ['#f6c452', '#dea02a', '#a97514'], ore: ['#b9c9c2', '#94a79f', '#667871'],
};

/** A resource card (the supplied artwork). `n` shows a count badge. */
export function CardFace({ res, n, className = '' }: { res: Resource; n?: number | string; className?: string }) {
  return (
    <span className={`cardface img ${className}`} data-card={res}>
      <img src={CARD_IMG[res]} alt={res} draggable={false} />
      {n !== undefined && <span className="cf-count">{n}</span>}
    </span>
  );
}
export function UnknownCard({ n, className = '' }: { n?: number | string; className?: string }) {
  return (
    <span className={`cardface unknown ${className}`}>
      <svg viewBox="0 0 24 30" width="62%" aria-hidden><text x="12" y="25" textAnchor="middle" fontSize="28" fontWeight="900" fill="#cfe0ff" stroke="#1d3d99" strokeWidth=".6">?</text></svg>
      {n !== undefined && <span className="cf-count">{n}</span>}
    </span>
  );
}
const DEV_LABEL: Record<string, string> = { knight: 'Knight', roadBuilding: 'Roads', yearOfPlenty: 'Plenty', monopoly: 'Monopoly', victoryPoint: '+1 VP' };
/** Development card (the supplied artwork); `type` adds a label ribbon, no type shows the plain back. */
export function DevFace({ type, n, className = '' }: { type?: string; n?: number | string; className?: string }) {
  return (
    <span className={`cardface img dev ${className}`} data-dev={type}>
      <img src={CARD_IMG.dev} alt="development card" draggable={false} />
      {type && <span className={`dev-label ${type === 'victoryPoint' ? 'vp' : ''}`}>{DEV_LABEL[type]}</span>}
      {n !== undefined && <span className="cf-count">{n}</span>}
    </span>
  );
}

/** Round avatar with a white silhouette (person with hat, or robot for bots). */
export function Avatar({ color, bot, size = 56 }: { color: string; bot?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className="avatar-svg" aria-hidden>
      <defs><radialGradient id={`av-${color.slice(1)}`} cx="40%" cy="30%" r="80%"><stop offset="0" stopColor={shade(color, 0.28)} /><stop offset="1" stopColor={shade(color, -0.15)} /></radialGradient></defs>
      <circle cx="32" cy="32" r="30" fill={`url(#av-${color.slice(1)})`} stroke="#fff" strokeWidth="3" />
      <circle cx="32" cy="32" r="30" fill="none" stroke={shade(color, -0.4)} strokeWidth="1" />
      {bot ? (
        <g fill="#fff"><rect x="16" y="20" width="32" height="26" rx="6" /><rect x="30" y="12" width="4" height="9" /><circle cx="32" cy="11" r="3" /><circle cx="25" cy="31" r="4.2" fill={shade(color, -0.35)} /><circle cx="39" cy="31" r="4.2" fill={shade(color, -0.35)} /><rect x="24" y="39" width="16" height="3" rx="1.5" fill={shade(color, -0.35)} /></g>
      ) : (
        <g fill="#fff"><path d="M16 56c0-12 7-18 16-18s16 6 16 18z" /><circle cx="32" cy="29" r="8" /><path d="M21 24h22l-2-7c-1-3-5-4-9-4s-8 1-9 4z" fill="#fff" stroke={shade(color, -0.35)} strokeWidth="1.4" /><rect x="18" y="23" width="28" height="3.4" rx="1.7" fill="#fff" stroke={shade(color, -0.35)} strokeWidth="1.2" /></g>
      )}
    </svg>
  );
}

export const ArmyIcon = ({ color = '#9a968c', size = 38 }: { color?: string; size?: number }) => (
  <svg viewBox="0 0 48 40" width={size} height={size * 0.83} aria-label="knights played"><g fill={color} stroke="#fff" strokeWidth="1.4"><circle cx="24" cy="10" r="6" /><path d="M13 32c0-9 5-14 11-14s11 5 11 14z" /><circle cx="11" cy="16" r="5" opacity=".85" /><path d="M2 34c0-8 4-12 9-12 2 0 4 .6 5 1.6-2 3-3 6-3 10.4z" opacity=".85" /><circle cx="37" cy="16" r="5" opacity=".85" /><path d="M46 34c0-8-4-12-9-12-2 0-4 .6-5 1.6 2 3 3 6 3 10.4z" opacity=".85" /></g></svg>
);
export const RoadLenIcon = ({ color = '#9a968c', size = 40 }: { color?: string; size?: number }) => (
  <svg viewBox="0 0 48 32" width={size} height={size * 0.67} aria-label="longest road"><path d="M3 28Q24-6 45 28" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" /><path d="M3 28Q24-6 45 28" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray="5 3" /></svg>
);
export const BankIcon = () => (
  <svg viewBox="0 0 56 56" width="44" height="44" aria-label="bank"><path d="M28 5L5 17v4h46v-4z" fill="#c9a24a" stroke="#6f5518" strokeWidth="1.6" strokeLinejoin="round" /><rect x="7" y="21" width="42" height="4" fill="#e6c76a" stroke="#6f5518" strokeWidth="1.2" /><g fill="#d9b85c" stroke="#6f5518" strokeWidth="1.2"><rect x="10" y="26" width="6" height="18" /><rect x="22" y="26" width="6" height="18" /><rect x="34" y="26" width="6" height="18" /></g><rect x="5" y="44" width="46" height="6" rx="1" fill="#c9a24a" stroke="#6f5518" strokeWidth="1.4" /><circle cx="28" cy="14" r="4" fill="#f1d98a" stroke="#6f5518" strokeWidth="1" /></svg>
);

/* action-bar icons (coloured with the player's colour) */
export const TradeIcon = () => (<svg viewBox="0 0 64 64" width="70%" aria-hidden><rect x="10" y="8" width="22" height="30" rx="3" fill="#f2c14e" stroke="#9a6f10" strokeWidth="2" /><rect x="30" y="26" width="22" height="30" rx="3" fill="#c9694f" stroke="#7b3524" strokeWidth="2" /><path d="M40 14c8 0 14 4 13 11M53 25l-5-4M53 25l-3 6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><path d="M24 50c-8 0-14-4-13-11M11 39l5 4M11 39l3-6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>);
export const BuyDevIcon = () => (<svg viewBox="0 0 64 64" width="64%" aria-hidden><rect x="12" y="6" width="40" height="52" rx="5" fill="#8263b4" stroke="#3d2a73" strokeWidth="2.4" /><circle cx="32" cy="30" r="14" fill="#7fd0f2" stroke="#fff" strokeWidth="2.5" /><path d="M18 38q14-16 28 0v-8H18z" fill="#7bc65a" opacity=".9" /><path d="M26 40L38 21" stroke="#7a4a1f" strokeWidth="3.4" strokeLinecap="round" /><path d="M35 20l7 4-3 4z" fill="#9aa0a6" stroke="#555" strokeWidth="1" /></svg>);
export const BuildIcon = ({ kind, color }: { kind: 'road' | 'settlement' | 'city'; color: string }) => {
  const dark = shade(color, -0.45);
  return kind === 'road' ? (<svg viewBox="0 0 64 64" width="42%" aria-hidden><rect x="25" y="6" width="14" height="52" rx="4" fill={color} stroke={dark} strokeWidth="2.6" /><rect x="29" y="9" width="3" height="46" rx="1.5" fill="#fff" opacity=".35" /></svg>)
    : kind === 'settlement' ? (<svg viewBox="0 0 64 64" width="60%" aria-hidden><path d="M8 54V28L32 8l24 20v26z" fill={color} stroke={dark} strokeWidth="2.6" strokeLinejoin="round" /><path d="M8 28L32 8l24 20h-7L32 15 15 28z" fill="#fff" opacity=".3" /><rect x="26" y="36" width="12" height="18" rx="2" fill={dark} opacity=".6" /></svg>)
    : (<svg viewBox="0 0 72 64" width="68%" aria-hidden><path d="M6 54V26h18V14L36 4l12 10v8h18v32z" fill={color} stroke={dark} strokeWidth="2.6" strokeLinejoin="round" /><path d="M24 14L36 4l12 10h-5L36 9l-7 5z" fill="#fff" opacity=".3" /><rect x="30" y="36" width="10" height="18" rx="2" fill={dark} opacity=".6" /><rect x="52" y="30" width="7" height="7" fill="#fff" opacity=".6" /></svg>);
};
export const EndTurnIcon = () => (<svg viewBox="0 0 64 64" width="66%" aria-hidden><path d="M8 10l24 22L8 54z" fill="#dcecf7" stroke="#1d3a5a" strokeWidth="4" strokeLinejoin="round" /><path d="M32 10l24 22L32 54z" fill="#dcecf7" stroke="#1d3a5a" strokeWidth="4" strokeLinejoin="round" /></svg>);
export const CogIcon = () => (<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden><path d="M14 2h4l1 4 3 1.3 3.5-2.2 2.8 2.8-2.2 3.5L27 14l4 1v4l-4 1-1.3 3 2.2 3.5-2.8 2.8-3.5-2.2L19 27l-1 4h-4l-1-4-3-1.3-3.5 2.2-2.8-2.8 2.2-3.5L5 20l-4-1v-4l4-1 1.3-3L4.1 7.5l2.8-2.8 3.5 2.2L13 6z" fill="#fff" transform="scale(.9) translate(1.6 1.6)" /><circle cx="16" cy="16" r="5" fill="#2c639f" /></svg>);
export const BookIcon = () => (<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden><path d="M2 8q7-3 14 1 7-4 14-1v18q-7-3-14 1-7-4-14-1z" fill="#fff" stroke="#2c639f" strokeWidth="1.2" /><path d="M16 9v18" stroke="#2c639f" strokeWidth="1.6" /></svg>);
export const ExpandIcon = () => (<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden><path d="M3 12V3h9M20 3h9v9M29 20v9h-9M12 29H3v-9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>);
export const InfoIcon = () => (<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden><circle cx="16" cy="16" r="13" fill="#fff" /><circle cx="16" cy="9.5" r="2.2" fill="#2c639f" /><path d="M13.5 14h3.5v9h2.5" fill="none" stroke="#2c639f" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>);
export const MiniDie = ({ v }: { v: number }) => {
  const P: Record<number, number[][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  return <svg viewBox="-12 -12 24 24" width="22" height="22" className="mini-die" aria-label={`die ${v}`}><rect x="-11" y="-11" width="22" height="22" rx="4" fill="#e9eef3" stroke="#3b4350" strokeWidth="1.5" />{P[v]!.map(([x, y], i) => <circle key={i} cx={x! * 5.2} cy={y! * 5.2} r="1.9" fill="#222" />)}</svg>;
};

/* ===================================================================== trade window icons */
export const GroupIcon = ({ size = 34 }: { size?: number }) => (
  <svg viewBox="0 0 48 40" width={size} height={size * 0.83} aria-label="players"><g fill="#fff" stroke="#6d7a86" strokeWidth="1.6"><circle cx="24" cy="11" r="7" /><path d="M10 35c0-10 6-15 14-15s14 5 14 15z" /><circle cx="9" cy="17" r="5.5" /><path d="M0 34c0-8 4-12 9-12 2 0 3.5.5 5 1.6-2.4 3-3.6 6.4-3.6 10.4z" /><circle cx="39" cy="17" r="5.5" /><path d="M48 34c0-8-4-12-9-12-2 0-3.5.5-5 1.6 2.4 3 3.6 6.4 3.6 10.4z" /></g></svg>
);
export const ArrowIcon = ({ dir, color }: { dir: 'up' | 'down'; color: string }) => (
  <svg viewBox="0 0 24 30" width="22" height="28" aria-hidden style={{ transform: dir === 'up' ? 'none' : 'rotate(180deg)' }}><path d="M12 2L2 14h6v14h8V14h6z" fill={color} stroke="#1b3a22" strokeWidth="1.6" strokeLinejoin="round" /></svg>
);
export const CloseIcon = () => (<svg viewBox="0 0 32 32" width="62%" aria-hidden><path d="M7 7l18 18M25 7L7 25" stroke="#e24b3f" strokeWidth="6" strokeLinecap="round" /><path d="M7 7l18 18M25 7L7 25" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".5" /></svg>);
export const CheckBadge = () => (<svg viewBox="0 0 20 20" width="1.1em" height="1.1em" className="check-badge" aria-hidden><path d="M3 10.5l4.5 4.5L17 5" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /><path d="M3 10.5l4.5 4.5L17 5" fill="none" stroke="#2a9d4a" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>);
export const BankBuildingIcon = () => (
  <svg viewBox="0 0 56 56" width="62%" aria-hidden><path d="M28 5L5 17v4h46v-4z" fill="#8fb4c4" stroke="#3b5e6e" strokeWidth="1.8" strokeLinejoin="round" /><rect x="7" y="21" width="42" height="4" fill="#a9c9d6" stroke="#3b5e6e" strokeWidth="1.3" /><g fill="#9bbccb" stroke="#3b5e6e" strokeWidth="1.3"><rect x="10" y="26" width="6" height="18" /><rect x="22" y="26" width="6" height="18" /><rect x="34" y="26" width="6" height="18" /></g><rect x="5" y="44" width="46" height="6" rx="1" fill="#8fb4c4" stroke="#3b5e6e" strokeWidth="1.5" /></svg>
);
export const AnyCard = ({ n, className = '' }: { n?: number; className?: string }) => (
  <span className={`cardface unknown ${className}`} data-card="any" title="Any card — the other player chooses">
    <svg viewBox="0 0 24 30" width="62%" aria-hidden><text x="12" y="25" textAnchor="middle" fontSize="28" fontWeight="900" fill="#cfe0ff" stroke="#1d3d99" strokeWidth=".6">?</text></svg>
    {n !== undefined && <span className="cf-count">{n}</span>}
  </span>
);
