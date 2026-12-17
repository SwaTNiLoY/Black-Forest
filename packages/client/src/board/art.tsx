import { mulberry32, TERRAIN_RESOURCE, type Resource, type TerrainType } from '@bf/shared';
import { ICON_IMG } from '../ui/cardArt';

export const S = 60; // hex circumradius in board units
export const FONT = "'Nunito','Fredoka','Trebuchet MS','Segoe UI',system-ui,sans-serif";
export const OCEAN = '#2c639f';

/** lighten (+) or darken (-) a #rrggbb colour */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, '0')).join('')}`;
}

const GROUND: Record<Exclude<TerrainType, 'sea'>, [string, string, string]> = {
  forest: ['#5fd466', '#2fb347', '#17832f'],
  pasture: ['#d2f25c', '#a9da34', '#7fb01c'],
  fields: ['#ffdb55', '#f4b52b', '#c98a10'],
  hills: ['#ff8c4f', '#e2662e', '#aa431b'],
  mountains: ['#cdd3d6', '#a3acb1', '#737d83'],
  desert: ['#f6e6a8', '#e2cb80', '#b9a35f'],
};

/** Shared <defs>: only cheap gradients (no blur or shadow filters, which made the board soft and slow). */
export function BoardDefs() {
  return (
    <defs>
      {(Object.keys(GROUND) as Array<keyof typeof GROUND>).map((k) => (
        <radialGradient key={k} id={`g-${k}`} cx="50%" cy="38%" r="80%"><stop offset="0%" stopColor={GROUND[k][0]} /><stop offset="100%" stopColor={GROUND[k][1]} /></radialGradient>
      ))}
      <radialGradient id="g-ocean" cx="50%" cy="45%" r="75%"><stop offset="0%" stopColor="#3b8fe0" /><stop offset="100%" stopColor="#2468b6" /></radialGradient>
      <linearGradient id="g-light" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#fff" stopOpacity=".3" /><stop offset="45%" stopColor="#fff" stopOpacity="0" /><stop offset="100%" stopColor="#000" stopOpacity=".18" /></linearGradient>
      <radialGradient id="g-fog" cx="50%" cy="40%" r="70%"><stop offset="0%" stopColor="#eef0f3" /><stop offset="100%" stopColor="#c7cbd1" /></radialGradient>
      <linearGradient id="g-pawn" x1="0" x2="1"><stop offset="0" stopColor="#dcdcdc" /><stop offset=".55" stopColor="#adadad" /><stop offset="1" stopColor="#848484" /></linearGradient>
    </defs>
  );
}

export const groundFill = (t: TerrainType) => (t === 'sea' ? 'none' : `url(#g-${t})`);
export const groundStroke = (t: TerrainType) => (t === 'sea' ? 'none' : GROUND[t][2]);

const Cactus = () => (
  <g><path d="M0 14V-12M0 3Q-9 3-9-6M0-1Q8-1 8-9" stroke="#3f6f33" strokeWidth="6" fill="none" strokeLinecap="round" /><path d="M0 14V-12" stroke="#6ba05a" strokeWidth="1.6" strokeLinecap="round" /></g>
);

const Tufts = ({ q, r }: { q: number; r: number }) => {
  const rnd = mulberry32(q * 7919 + r * 104729 + 5);
  return (
    <g stroke="#1f6b2a" strokeWidth="1.3" strokeLinecap="round" opacity=".45" fill="none">
      {[[-38, 18], [37, 20], [-34, -24], [38, -14]].map(([x, y], i) => (
        <path key={i} transform={`translate(${Math.round(x! + (rnd() - 0.5) * 4)} ${Math.round(y! + (rnd() - 0.5) * 4)})`} d="M-4 0L-2-5M0 0L0-7M4 0L2-5" />
      ))}
    </g>
  );
};

/** Circular resource emblem (from the supplied card art) */
export function Emblem({ res, r = 20, cx = 0, cy = 0 }: { res: Resource; r?: number; cx?: number; cy?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy + 1} r={r + 2.5} fill="#000" opacity=".22" />
      <circle cx={cx} cy={cy} r={r + 2} fill="#fff" />
      <image href={ICON_IMG[res]} x={cx - r} y={cy - r} width={r * 2} height={r * 2} />
    </g>
  );
}

/** One land tile, drawn around (0,0). `rel` are the six corners relative to the centre. */
export function HexTile({ terrain, rel, q, r }: { terrain: TerrainType; rel: Array<{ x: number; y: number }>; q: number; r: number }) {
  const pts = rel.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const inner = rel.map((p) => `${(p.x * 0.9).toFixed(1)},${(p.y * 0.9).toFixed(1)}`).join(' ');
  const res = TERRAIN_RESOURCE[terrain];
  return (
    <g>
      <polygon points={pts} fill={groundFill(terrain)} stroke={groundStroke(terrain)} strokeWidth="3" strokeLinejoin="round" />
      <polygon points={pts} fill="url(#g-light)" />
      <polygon points={inner} fill="none" stroke="#fff" strokeOpacity=".2" strokeWidth="2" strokeLinejoin="round" />
      {terrain !== 'sea' && (<g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <polyline points={`${rel[4]!.x * 0.97},${rel[4]!.y * 0.97} ${rel[5]!.x * 0.97},${rel[5]!.y * 0.97} ${rel[0]!.x * 0.97},${rel[0]!.y * 0.97} ${rel[1]!.x * 0.97},${rel[1]!.y * 0.97}`} stroke="#fff" strokeOpacity=".4" strokeWidth="2.4" />
        <polyline points={`${rel[1]!.x * 0.97},${rel[1]!.y * 0.97} ${rel[2]!.x * 0.97},${rel[2]!.y * 0.97} ${rel[3]!.x * 0.97},${rel[3]!.y * 0.97} ${rel[4]!.x * 0.97},${rel[4]!.y * 0.97}`} stroke="#000" strokeOpacity=".16" strokeWidth="2.4" />
      </g>)}
      {(terrain === 'forest' || terrain === 'pasture' || terrain === 'fields') && <Tufts q={q} r={r} />}
      {res ? <Emblem res={res} r={19} cy={-17} /> : terrain === 'desert' ? <g transform="translate(0 -4) scale(1.3)"><Cactus /></g> : null}
    </g>
  );
}

export function NumberToken({ n, hot }: { n: number; hot?: boolean }) {
  const red = n === 6 || n === 8;
  const pips = 6 - Math.abs(7 - n);
  return (
    <g className={hot ? 'token token-hot' : 'token'}>
      <rect x="-17" y="-13" width="34" height="30" rx="6" fill="#000" opacity=".22" />
      <rect x="-17" y="-15" width="34" height="30" rx="6" fill="#f6f2e6" stroke="#bdb293" strokeWidth="1.3" />
      <text y={n >= 10 ? 5 : 6} textAnchor="middle" fontSize={n >= 10 ? 20 : 22} fontWeight="900" fontFamily={FONT} fill={red ? '#c4251c' : '#1e4d2b'} letterSpacing="-1">{n}</text>
      <g fill={red ? '#c4251c' : '#1e4d2b'}>
        {Array.from({ length: pips }, (_, i) => <circle key={i} cx={(i - (pips - 1) / 2) * 4} cy="10.6" r="1.2" />)}
      </g>
    </g>
  );
}

/** Grey pawn, drawn with its feet at (0,0). */
export function Robber() {
  return (
    <g>
      <ellipse cx="0" cy="2" rx="13" ry="4" fill="#000" opacity=".3" />
      <path d="M-11 0Q-11-8-6-12Q-9-14-6-19A8 8 0 1 1 6-19Q9-14 6-12Q11-8 11 0Z" fill="url(#g-pawn)" stroke="#5f5f5f" strokeWidth="1.6" strokeLinejoin="round" />
      <ellipse cx="-3" cy="-23" rx="2.2" ry="3" fill="#fff" opacity=".45" />
    </g>
  );
}

const INK = '#1a1a24';

/** Settlement (cottage with a two-tone roof and chimney) or city (hall with a flagged tower), centred on the vertex. */
export function House({ color, city, ghost }: { color: string; city?: boolean; ghost?: boolean }) {
  const roofLit = shade(color, 0.22), roofShade = shade(color, -0.28), wall = shade(color, 0.78), wallShade = shade(color, 0.45);
  const glow = '#ffe27a';
  return city ? (
    <g opacity={ghost ? 0.65 : 1}>
      <ellipse cx="0" cy="13" rx="21" ry="4.5" fill="#000" opacity=".3" />
      {/* hall */}
      <rect x="-5" y="-1" width="23" height="13" fill={wall} stroke={INK} strokeWidth="1.8" />
      <rect x="9" y="-1" width="9" height="13" fill={wallShade} opacity=".55" />
      <rect x="11" y="-14" width="4.2" height="9" fill="#b0503e" stroke={INK} strokeWidth="1.3" />
      <path d="M-7 -1L6.5 -13 20 -1Z" fill={roofShade} /><path d="M-7 -1L6.5 -13 6.5 -1Z" fill={roofLit} /><path d="M-7 -1L6.5 -13 20 -1Z" fill="none" stroke={INK} strokeWidth="1.9" strokeLinejoin="round" />
      <rect x="3.6" y="4" width="5.4" height="8" rx="1" fill="#6a3d1c" stroke={INK} strokeWidth="1" />
      <rect x="-1.5" y="3" width="3.6" height="3.6" fill={glow} stroke={INK} strokeWidth=".9" /><rect x="12" y="3" width="3.6" height="3.6" fill={glow} stroke={INK} strokeWidth=".9" />
      {/* tower with a pennant */}
      <rect x="-19" y="-10" width="13" height="22" fill={wall} stroke={INK} strokeWidth="1.8" />
      <rect x="-12" y="-10" width="6" height="22" fill={wallShade} opacity=".55" />
      <path d="M-21 -10L-12.5 -24 -4 -10Z" fill={roofShade} /><path d="M-21 -10L-12.5 -24 -12.5 -10Z" fill={roofLit} /><path d="M-21 -10L-12.5 -24 -4 -10Z" fill="none" stroke={INK} strokeWidth="1.9" strokeLinejoin="round" />
      <path d="M-12.5 -24V-31" stroke={INK} strokeWidth="1.6" /><path d="M-12.5 -31L-5 -29 -12.5 -26.5Z" fill="#fff" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="-15" y="-5" width="4.2" height="5" rx="2" fill={glow} stroke={INK} strokeWidth=".9" />
      <path d="M-17 -8L-14 -22" stroke="#fff" strokeOpacity=".55" strokeWidth="1.6" strokeLinecap="round" />
    </g>
  ) : (
    <g opacity={ghost ? 0.65 : 1}>
      <ellipse cx="0" cy="12" rx="15" ry="3.8" fill="#000" opacity=".3" />
      <rect x="-9" y="-1" width="18" height="12" fill={wall} stroke={INK} strokeWidth="1.8" />
      <rect x="2" y="-1" width="7" height="12" fill={wallShade} opacity=".55" />
      <rect x="4.5" y="-12" width="4" height="8" fill="#b0503e" stroke={INK} strokeWidth="1.3" />
      <path d="M-12 0L0 -14 12 0Z" fill={roofShade} /><path d="M-12 0L0 -14 0 0Z" fill={roofLit} /><path d="M-12 0L0 -14 12 0Z" fill="none" stroke={INK} strokeWidth="1.9" strokeLinejoin="round" />
      <path d="M-9.5 -2L-2.5 -10" stroke="#fff" strokeOpacity=".6" strokeWidth="1.7" strokeLinecap="round" />
      <rect x="-2.4" y="4" width="4.8" height="7" rx="1" fill="#6a3d1c" stroke={INK} strokeWidth="1" />
      <rect x="-7.4" y="2.4" width="3.6" height="3.6" fill={glow} stroke={INK} strokeWidth=".9" /><rect x="3.8" y="2.4" width="3.6" height="3.6" fill={glow} stroke={INK} strokeWidth=".9" />
    </g>
  );
}

/** A glossy road segment between two points: dark outline, coloured body, lit top edge, shaded bottom edge, plank ticks. */
export function RoadBar({ x1, y1, x2, y2, color, ghost }: { x1: number; y1: number; x2: number; y2: number; color: string; ghost?: boolean }) {
  const l = { x1, y1, x2, y2 };
  return (
    <g opacity={ghost ? 0.8 : 1} strokeLinecap="round">
      <line {...l} pathLength={1} stroke="#000" strokeOpacity=".25" strokeWidth="13" transform="translate(0 2)" />
      <line {...l} pathLength={1} stroke={INK} strokeWidth="13" />
      <line {...l} pathLength={1} stroke={color} strokeWidth="9" />
      <line {...l} pathLength={1} stroke={shade(color, -0.32)} strokeOpacity=".7" strokeWidth="3.4" transform="translate(0 2.3)" />
      <line {...l} pathLength={1} stroke={shade(color, 0.5)} strokeOpacity=".85" strokeWidth="2.6" transform="translate(0 -2.1)" />
      <line {...l} stroke={shade(color, -0.45)} strokeOpacity=".45" strokeWidth="9" strokeLinecap="butt" strokeDasharray="1.2 7" />
    </g>
  );
}

/** Port boat: sail shows the resource emblem and the ratio. */
export function Ship({ ratio, res }: { ratio: string; res?: Resource }) {
  return (
    <g>
      <ellipse cx="0" cy="17" rx="19" ry="5" fill="#bfe3f7" opacity=".85" />
      <path d="M-18 7Q0 17 18 7L14 15Q0 20-14 15Z" fill="#c98a37" stroke="#8a5a1d" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M0-26V8" stroke="#6b4519" strokeWidth="2" />
      <path d="M-17 7Q-20-15-2-22V7Z" fill="#fbfbf8" stroke="#c9cdd2" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M3-22Q17-12 15 6L3 7Z" fill="#f1f1ec" stroke="#c9cdd2" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M0-26L11-29 0-29Z" fill="#fff" />
      {res ? <Emblem res={res} r={7.5} cx={-9} cy={-10} /> : <g><circle cx="-9" cy="-10" r="8" fill="#3b78e8" stroke="#fff" strokeWidth="1.5" /><text x="-9" y="-6" textAnchor="middle" fontSize="12" fontWeight="900" fill="#fff" fontFamily={FONT}>?</text></g>}
      <text x="-9" y="3" textAnchor="middle" fontSize="8.5" fontWeight="900" fontFamily={FONT} fill="#4a3426">{ratio}</text>
    </g>
  );
}

/** Scalloped cloud covering one fog hex, centred on (0,0). Same shape rules for land and sea so nothing leaks. */
export function Cloud({ seed }: { seed: number }) {
  const rnd = mulberry32(seed);
  const N = 12, R = S * 0.77;
  const pts = Array.from({ length: N }, (_, i) => { const a = (i / N) * Math.PI * 2 + (rnd() - 0.5) * 0.18, r = R * (0.93 + rnd() * 0.14); return [Math.cos(a) * r, Math.sin(a) * r * 0.97] as const; });
  let d = `M${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  for (let i = 0; i < N; i++) { const a = pts[i]!, b = pts[(i + 1) % N]!; const br = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.6; d += ` A${br.toFixed(1)} ${br.toFixed(1)} 0 0 1 ${b[0].toFixed(1)} ${b[1].toFixed(1)}`; }
  d += 'Z';
  return (
    <g>
      <path d={d} fill="none" stroke="#bfe6fb" strokeOpacity=".55" strokeWidth="11" strokeLinejoin="round" />
      <path d={d} fill="url(#g-fog)" stroke="#eef2f5" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M-18-12Q-6-22 6-14" stroke="#f6f8fa" strokeOpacity=".8" strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  );
}
