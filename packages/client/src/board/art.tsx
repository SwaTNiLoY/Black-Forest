import { mulberry32, type TerrainType } from '@bf/shared';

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

/** Shared <defs>: gradients and filters used by the board. */
export function BoardDefs() {
  return (
    <defs>
      {(Object.keys(GROUND) as Array<keyof typeof GROUND>).map((k) => (
        <radialGradient key={k} id={`g-${k}`} cx="50%" cy="38%" r="80%"><stop offset="0%" stopColor={GROUND[k][0]} /><stop offset="100%" stopColor={GROUND[k][1]} /></radialGradient>
      ))}
      <radialGradient id="g-ocean" cx="50%" cy="45%" r="75%"><stop offset="0%" stopColor="#3170ae" /><stop offset="100%" stopColor="#285a93" /></radialGradient>
      <radialGradient id="g-fog" cx="50%" cy="40%" r="70%"><stop offset="0%" stopColor="#dadbdd" /><stop offset="100%" stopColor="#bcbec2" /></radialGradient>
      <filter id="f-soft" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#04182c" floodOpacity=".5" /></filter>
      <filter id="f-blur4" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" /></filter>
      <filter id="f-glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
    </defs>
  );
}

export const groundFill = (t: TerrainType) => (t === 'sea' ? 'none' : `url(#g-${t})`);
export const groundStroke = (t: TerrainType) => (t === 'sea' ? 'none' : GROUND[t][2]);

/* ---------------------------------------------------------------- terrain icons (flat, ~34px) */
export function TerrainIcon({ terrain }: { terrain: TerrainType }) {
  switch (terrain) {
    case 'forest': return (<g><path d="M0-17L11-2H6L13 9H-13L-6-2H-11Z" fill="#1f6d2e" stroke="#154f20" strokeWidth="1.2" strokeLinejoin="round" /><rect x="-2" y="9" width="4" height="6" fill="#6a4426" /><path d="M0-17L4-10-4-10Z" fill="#3c9a4a" opacity=".7" /></g>);
    case 'pasture': return (<g><path d="M-9 14v6M7 14v6" stroke="#3c3d44" strokeWidth="2.6" strokeLinecap="round" transform="translate(0 -9)" /><g fill="#fbfbf6" stroke="#aeb3a6" strokeWidth="1"><circle cx="-8" cy="0" r="7" /><circle cx="0" cy="-5" r="7.5" /><circle cx="8" cy="0" r="7" /><circle cx="-1" cy="4" r="7" /></g><ellipse cx="14" cy="-1" rx="5" ry="5.6" fill="#3c3d44" /><circle cx="15.2" cy="-2.6" r="1" fill="#fff" /></g>);
    case 'fields': return (<g transform="translate(0 2)"><path d="M0 16V-4" stroke="#8a5a14" strokeWidth="2" strokeLinecap="round" /><g fill="#f7dc72" stroke="#a97312" strokeWidth="1"><ellipse cx="0" cy="-12" rx="3.4" ry="6" /><ellipse cx="-7" cy="-4" rx="3.2" ry="5.6" transform="rotate(-28 -7 -4)" /><ellipse cx="7" cy="-4" rx="3.2" ry="5.6" transform="rotate(28 7 -4)" /><ellipse cx="-7" cy="5" rx="3.2" ry="5.6" transform="rotate(-28 -7 5)" /><ellipse cx="7" cy="5" rx="3.2" ry="5.6" transform="rotate(28 7 5)" /></g></g>);
    case 'hills': return (<g><rect x="-15" y="-10" width="30" height="22" rx="2.5" fill="#c4562f" stroke="#7d321a" strokeWidth="1.4" /><path d="M-15 1h30M-5-10v11M7 1v11M-9 1v11" stroke="#f0b49a" strokeWidth="1.5" /></g>);
    case 'mountains': return (<g transform="translate(0 2)"><ellipse cx="-6" cy="4" rx="9" ry="6.5" fill="#f1f3f2" stroke="#8a908c" strokeWidth="1.2" /><ellipse cx="7" cy="1" rx="8" ry="6" fill="#e6e9e8" stroke="#8a908c" strokeWidth="1.2" /><ellipse cx="0" cy="-6" rx="7" ry="5" fill="#fafbfa" stroke="#8a908c" strokeWidth="1.2" /></g>);
    case 'desert': return (<g><path d="M0 14V-12M0 3Q-9 3-9-6M0-1Q8-1 8-9" stroke="#4d7d3f" strokeWidth="5" fill="none" strokeLinecap="round" /><path d="M0 14V-12" stroke="#6ba05a" strokeWidth="1.5" strokeLinecap="round" /></g>);
    default: return null;
  }
}

const Tufts = ({ q, r }: { q: number; r: number }) => {
  const rnd = mulberry32(q * 7919 + r * 104729 + 5);
  return (
    <g stroke="#1f6b2a" strokeWidth="1.3" strokeLinecap="round" opacity=".5" fill="none">
      {[[-34, 20], [33, 22], [-30, -22], [36, -16]].map(([x, y], i) => (
        <path key={i} transform={`translate(${x! + (rnd() - 0.5) * 4} ${y! + (rnd() - 0.5) * 4})`} d="M-4 0L-2-5M0 0L0-7M4 0L2-5" />
      ))}
    </g>
  );
};

/** One land tile, drawn around (0,0). `rel` are the six corners relative to the centre. */
export function HexTile({ terrain, rel, q, r }: { terrain: TerrainType; rel: Array<{ x: number; y: number }>; q: number; r: number }) {
  const pts = rel.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const inner = rel.map((p) => `${(p.x * 0.9).toFixed(1)},${(p.y * 0.9).toFixed(1)}`).join(' ');
  return (
    <g>
      <polygon points={pts} fill={groundFill(terrain)} stroke={groundStroke(terrain)} strokeWidth="3" strokeLinejoin="round" />
      <polygon points={inner} fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="2" strokeLinejoin="round" />
      {(terrain === 'forest' || terrain === 'pasture' || terrain === 'fields') && <Tufts q={q} r={r} />}
      <g transform={`translate(0 ${terrain === 'desert' ? -6 : -36}) scale(${terrain === 'desert' ? 1.2 : 1.02})`}><TerrainIcon terrain={terrain} /></g>
    </g>
  );
}

export function NumberToken({ n, hot }: { n: number; hot?: boolean }) {
  const red = n === 6 || n === 8;
  const pips = 6 - Math.abs(7 - n);
  return (
    <g className={hot ? 'token token-hot' : 'token'} filter="url(#f-soft)">
      <rect x="-18" y="-16" width="36" height="32" rx="6" fill="#f3eee0" stroke="#bdb293" strokeWidth="1.4" />
      <text y={n >= 10 ? 5 : 6} textAnchor="middle" fontSize={n >= 10 ? 21 : 23} fontWeight="900" fontFamily={FONT} fill={red ? '#c4251c' : '#1e4d2b'} letterSpacing="-1">{n}</text>
      <g fill={red ? '#c4251c' : '#1e4d2b'}>
        {Array.from({ length: pips }, (_, i) => <circle key={i} cx={(i - (pips - 1) / 2) * 4} cy="11.5" r="1.25" />)}
      </g>
    </g>
  );
}

/** Grey pawn, drawn with its feet at (0,0). */
export function Robber() {
  return (
    <g filter="url(#f-soft)">
      <ellipse cx="0" cy="1" rx="12" ry="4" fill="#000" opacity=".28" />
      <defs><linearGradient id="g-pawn" x1="0" x2="1"><stop offset="0" stopColor="#d8d8d8" /><stop offset=".55" stopColor="#a9a9a9" /><stop offset="1" stopColor="#808080" /></linearGradient></defs>
      <path d="M-11 0Q-11-8-6-12Q-9-14-6-19A8 8 0 1 1 6-19Q9-14 6-12Q11-8 11 0Z" fill="url(#g-pawn)" stroke="#5f5f5f" strokeWidth="1.6" strokeLinejoin="round" />
      <ellipse cx="-3" cy="-23" rx="2.2" ry="3" fill="#fff" opacity=".45" />
    </g>
  );
}

/** House (settlement) or city, drawn centred on the vertex. */
export function House({ color, city, ghost }: { color: string; city?: boolean; ghost?: boolean }) {
  const dark = shade(color, -0.45), light = shade(color, 0.35);
  return city ? (
    <g opacity={ghost ? 0.65 : 1} filter="url(#f-soft)">
      <path d="M-16 12V-1H-5V-9L3-16 11-9V-3H16V12Z" fill={color} stroke="#17171c" strokeWidth="2" strokeLinejoin="round" />
      <path d="M-5-9L3-16 11-9 8-9 3-13-2-9Z" fill={light} />
      <path d="M11-3H16V12H11Z" fill={dark} opacity=".5" />
      <rect x="-2" y="3" width="5" height="9" fill="#17171c" opacity=".55" /><rect x="6" y="1" width="3" height="3" fill="#fff" opacity=".7" /><rect x="-12" y="4" width="3" height="3" fill="#fff" opacity=".7" />
    </g>
  ) : (
    <g opacity={ghost ? 0.65 : 1} filter="url(#f-soft)">
      <path d="M-11 11V-2L0-13 11-2V11Z" fill={color} stroke="#17171c" strokeWidth="2" strokeLinejoin="round" />
      <path d="M-11-2L0-13 11-2 8-2 0-9-8-2Z" fill={light} />
      <path d="M5-4L11-2V11H5Z" fill={dark} opacity=".45" />
      <rect x="-3" y="3" width="6" height="8" rx="1" fill="#17171c" opacity=".6" />
    </g>
  );
}

/** Port ship with sail showing the resource and ratio; centred on its position. */
export function Ship({ label, children }: { label: string; children?: React.ReactNode }) {
  return (
    <g filter="url(#f-soft)">
      <ellipse cx="0" cy="17" rx="19" ry="5" fill="#bfe3f7" opacity=".85" />
      <path d="M-18 7Q0 17 18 7L14 15Q0 20-14 15Z" fill="#c98a37" stroke="#8a5a1d" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M0-24V8" stroke="#6b4519" strokeWidth="2" />
      <path d="M-16 6Q-19-14-2-21V6Z" fill="#fbfbf8" stroke="#c9cdd2" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M3-21Q16-12 14 5L3 6Z" fill="#f1f1ec" stroke="#c9cdd2" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M0-24L10-27 0-27Z" fill="#fff" />
      <g transform="translate(-9 -20)">{children}</g>
      <text x="-8" y="4" textAnchor="middle" fontSize="8.5" fontWeight="900" fontFamily={FONT} fill="#4a3426">{label}</text>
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
  return (
    <g>
      <path d={d + 'Z'} fill="none" stroke="#bfe6fb" strokeOpacity=".8" strokeWidth="9" strokeLinejoin="round" filter="url(#f-blur4)" />
      <path d={d + 'Z'} fill="url(#g-fog)" stroke="#e9eef2" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M-18-12Q-6-22 6-14" stroke="#f4f6f8" strokeOpacity=".7" strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  );
}
