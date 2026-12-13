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
  forest: ['#4aab4e', '#37923f', '#276f31'],
  pasture: ['#b8d84a', '#9cbd34', '#7a9a24'],
  fields: ['#f3c64a', '#e0a92c', '#b98418'],
  hills: ['#dc7440', '#bf572c', '#8f3d1d'],
  mountains: ['#b3b7b2', '#979c97', '#6c726e'],
  desert: ['#e2d195', '#cfbb7a', '#a8955a'],
};

/** Shared <defs>: only cheap gradients (no blur or shadow filters, which made the board soft and slow). */
export function BoardDefs() {
  return (
    <defs>
      {(Object.keys(GROUND) as Array<keyof typeof GROUND>).map((k) => (
        <radialGradient key={k} id={`g-${k}`} cx="50%" cy="38%" r="80%"><stop offset="0%" stopColor={GROUND[k][0]} /><stop offset="100%" stopColor={GROUND[k][1]} /></radialGradient>
      ))}
      <radialGradient id="g-ocean" cx="50%" cy="45%" r="75%"><stop offset="0%" stopColor="#3170ae" /><stop offset="100%" stopColor="#285a93" /></radialGradient>
      <radialGradient id="g-fog" cx="50%" cy="40%" r="70%"><stop offset="0%" stopColor="#dcdde0" /><stop offset="100%" stopColor="#bfc1c5" /></radialGradient>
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
      <polygon points={inner} fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="2" strokeLinejoin="round" />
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

/** House (settlement) or city, drawn centred on the vertex. */
export function House({ color, city, ghost }: { color: string; city?: boolean; ghost?: boolean }) {
  const dark = shade(color, -0.45), light = shade(color, 0.35);
  return city ? (
    <g opacity={ghost ? 0.65 : 1}>
      <ellipse cx="0" cy="13" rx="19" ry="4" fill="#000" opacity=".28" />
      <path d="M-16 12V-1H-5V-9L3-16 11-9V-3H16V12Z" fill={color} stroke="#17171c" strokeWidth="2" strokeLinejoin="round" />
      <path d="M-5-9L3-16 11-9 8-9 3-13-2-9Z" fill={light} />
      <path d="M11-3H16V12H11Z" fill={dark} opacity=".5" />
      <rect x="-2" y="3" width="5" height="9" fill="#17171c" opacity=".55" /><rect x="6" y="1" width="3" height="3" fill="#fff" opacity=".7" /><rect x="-12" y="4" width="3" height="3" fill="#fff" opacity=".7" />
    </g>
  ) : (
    <g opacity={ghost ? 0.65 : 1}>
      <ellipse cx="0" cy="12" rx="14" ry="3.5" fill="#000" opacity=".28" />
      <path d="M-11 11V-2L0-13 11-2V11Z" fill={color} stroke="#17171c" strokeWidth="2" strokeLinejoin="round" />
      <path d="M-11-2L0-13 11-2 8-2 0-9-8-2Z" fill={light} />
      <path d="M5-4L11-2V11H5Z" fill={dark} opacity=".45" />
      <rect x="-3" y="3" width="6" height="8" rx="1" fill="#17171c" opacity=".6" />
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
