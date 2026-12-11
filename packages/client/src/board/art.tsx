import { mulberry32, type TerrainType } from '@bf/shared';

export const S = 60; // hex circumradius in board units

/** Shared <defs>: gradients, patterns and filters used by the board. */
export function BoardDefs() {
  const lg = (id: string, a: string, b: string) => (
    <radialGradient id={id} cx="50%" cy="42%" r="75%"><stop offset="0%" stopColor={a} /><stop offset="100%" stopColor={b} /></radialGradient>
  );
  return (
    <defs>
      {lg('g-forest', '#2f7a43', '#173d27')}
      {lg('g-hills', '#d9753f', '#9c4423')}
      {lg('g-pasture', '#a8da62', '#6aa83c')}
      {lg('g-fields', '#f2d45a', '#cf9f2a')}
      {lg('g-mountains', '#9aa3b2', '#5f6877')}
      {lg('g-desert', '#efdca4', '#cdb06a')}
      <linearGradient id="g-ocean" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#164a6b" /><stop offset="100%" stopColor="#0a2740" /></linearGradient>
      <pattern id="p-waves" width="46" height="26" patternUnits="userSpaceOnUse">
        <path d="M0 8q5.75-6 11.5 0t11.5 0 11.5 0 11.5 0M-11.5 21q5.75-6 11.5 0t11.5 0 11.5 0 11.5 0 11.5 0" fill="none" stroke="#7fc3e6" strokeOpacity=".16" strokeWidth="1.4" />
      </pattern>
      <filter id="f-land" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#02121f" floodOpacity=".55" /></filter>
      <filter id="f-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" /></filter>
      <filter id="f-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      <radialGradient id="g-cloud" cx="50%" cy="45%" r="60%"><stop offset="0%" stopColor="#f6f9fb" /><stop offset="100%" stopColor="#c7d3dc" /></radialGradient>
    </defs>
  );
}

export const TERRAIN_FILL: Record<TerrainType, string> = {
  forest: 'url(#g-forest)', hills: 'url(#g-hills)', pasture: 'url(#g-pasture)', fields: 'url(#g-fields)',
  mountains: 'url(#g-mountains)', desert: 'url(#g-desert)', sea: 'none',
};

type Pt = { x: number; y: number };
const ring = (rnd: () => number, n: number, rMin: number, rMax: number): Pt[] => {
  const pts: Pt[] = [];
  const off = rnd() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
    const r = (rMin + rnd() * (rMax - rMin)) * S;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.92 });
  }
  return pts.sort((a, b) => a.y - b.y);
};

const Pine = ({ p, s = 1, tone = 0 }: { p: Pt; s?: number; tone?: number }) => (
  <g transform={`translate(${p.x} ${p.y}) scale(${s})`}>
    <ellipse cx="0" cy="9" rx="6" ry="2" fill="#000" opacity=".22" />
    <rect x="-1.2" y="5" width="2.4" height="4.5" fill="#5b3a1d" />
    <polygon points="0,-13 6.5,-2 -6.5,-2" fill={tone ? '#256a3a' : '#1c5a30'} />
    <polygon points="0,-8 8.5,5 -8.5,5" fill={tone ? '#2f8049' : '#277a42'} />
    <polygon points="0,-13 2.2,-9 -2.2,-9" fill="#4aa569" opacity=".55" />
  </g>
);
const Sheep = ({ p, flip }: { p: Pt; flip: boolean }) => (
  <g transform={`translate(${p.x} ${p.y}) scale(${flip ? -1 : 1} 1)`}>
    <ellipse cx="0" cy="6" rx="8" ry="2" fill="#000" opacity=".2" />
    <path d="M-4 3v4M3 3v4" stroke="#33343a" strokeWidth="1.6" strokeLinecap="round" />
    <g fill="#fbfaf5" stroke="#b9bdc2" strokeWidth=".6"><circle cx="-4" cy="-1" r="4" /><circle cx="0" cy="-3" r="4.2" /><circle cx="4" cy="-1" r="4" /><circle cx="-1" cy="1.5" r="4" /></g>
    <ellipse cx="7.2" cy="-0.5" rx="2.6" ry="2.9" fill="#3a3b42" />
  </g>
);
const Mound = ({ p, s = 1 }: { p: Pt; s?: number }) => (
  <g transform={`translate(${p.x} ${p.y}) scale(${s})`}>
    <ellipse cx="0" cy="5" rx="11" ry="2.4" fill="#000" opacity=".2" />
    <path d="M-11 4q11-18 22 0z" fill="#e08a54" stroke="#8c4222" strokeWidth="1" />
    <path d="M-6 2q6-8 12 0M-3 -3q3-3 6 0" fill="none" stroke="#a9532b" strokeWidth="1" opacity=".8" />
  </g>
);
const Wheat = ({ p, s = 1 }: { p: Pt; s?: number }) => (
  <g transform={`translate(${p.x} ${p.y}) scale(${s})`}>
    {[-7, -3.5, 0, 3.5, 7].map((x) => (
      <g key={x}>
        <path d={`M${x} 8L${x} -3`} stroke="#9a6d12" strokeWidth="1.2" />
        <ellipse cx={x} cy="-5" rx="1.9" ry="4" fill="#f7d65e" stroke="#a97a16" strokeWidth=".6" />
      </g>
    ))}
  </g>
);
const Peak = ({ p, s = 1 }: { p: Pt; s?: number }) => (
  <g transform={`translate(${p.x} ${p.y}) scale(${s})`}>
    <ellipse cx="0" cy="7" rx="13" ry="2.6" fill="#000" opacity=".22" />
    <polygon points="-13,7 -2,-13 4,-3 8,-9 15,7" fill="#79828f" stroke="#4a525e" strokeWidth="1" strokeLinejoin="round" />
    <polygon points="-2,-13 3,-5 0,-6 -2.5,-3.5 -5,-6.5" fill="#f2f6fa" />
    <polygon points="8,-9 11.2,-3 8.5,-4.2 6.3,-2.5" fill="#f2f6fa" />
    <polygon points="-2,-13 -2,7 -13,7" fill="#000" opacity=".12" />
  </g>
);

/** Deterministic decorative scenery for a land hex, drawn around the number token. */
export function TerrainArt({ terrain, q, r }: { terrain: TerrainType; q: number; r: number }) {
  const rnd = mulberry32(q * 73856093 ^ r * 19349663 ^ 0x5bd1e995);
  switch (terrain) {
    case 'forest': return <>{ring(rnd, 9, 0.38, 0.72).map((p, i) => <Pine key={i} p={p} s={0.85 + rnd() * 0.45} tone={i % 2} />)}</>;
    case 'hills': return <>{ring(rnd, 5, 0.42, 0.68).map((p, i) => <Mound key={i} p={p} s={0.8 + rnd() * 0.5} />)}</>;
    case 'pasture': return <>{ring(rnd, 4, 0.45, 0.7).map((p, i) => <Sheep key={i} p={p} flip={rnd() < 0.5} />)}{ring(rnd, 8, 0.3, 0.75).map((p, i) => <circle key={`f${i}`} cx={p.x} cy={p.y} r="1.5" fill={i % 2 ? '#fff6a8' : '#ffd0e0'} opacity=".85" />)}</>;
    case 'fields': return <>{ring(rnd, 5, 0.44, 0.7).map((p, i) => <Wheat key={i} p={p} s={0.8 + rnd() * 0.35} />)}</>;
    case 'mountains': return <>{ring(rnd, 4, 0.4, 0.66).map((p, i) => <Peak key={i} p={p} s={0.75 + rnd() * 0.5} />)}</>;
    case 'desert': return (<>{ring(rnd, 4, 0.4, 0.72).map((p, i) => <path key={i} transform={`translate(${p.x} ${p.y})`} d="M-12 3q6-9 12 0t12 0" fill="none" stroke="#b99a54" strokeWidth="1.6" strokeLinecap="round" opacity=".8" />)}
      <g transform="translate(26 -14)"><path d="M0 8V-4M0 2q-6 0-6-6M0 0q6 0 6-5" stroke="#4d8a49" strokeWidth="3" fill="none" strokeLinecap="round" /></g></>);
    default: return null;
  }
}

export function NumberToken({ n, scale = 1 }: { n: number; scale?: number }) {
  const hot = n === 6 || n === 8;
  const pips = 6 - Math.abs(7 - n);
  return (
    <g transform={`scale(${scale})`}>
      <circle r="15.5" fill="#f6ecd0" stroke="#8a6a35" strokeWidth="1.4" />
      <circle r="13" fill="none" stroke="#d8c79a" strokeWidth=".8" />
      <text y={hot ? 3.5 : 3.8} textAnchor="middle" fontSize={hot ? 15 : 14} fontWeight="800" fontFamily="Georgia, serif" fill={hot ? '#c4201a' : '#2a2318'}>{n}</text>
      <g fill={hot ? '#c4201a' : '#3a3020'}>
        {Array.from({ length: pips }, (_, i) => <circle key={i} cx={(i - (pips - 1) / 2) * 3.2} cy="9" r="1.1" />)}
      </g>
    </g>
  );
}

export function Robber() {
  return (
    <g filter="url(#f-land)">
      <ellipse cx="0" cy="13" rx="9" ry="3" fill="#000" opacity=".35" />
      <path d="M-7 12q0-14 7-16 7 2 7 16z" fill="#23232b" stroke="#0b0b10" strokeWidth="1" />
      <circle cy="-8" r="5.2" fill="#2d2d36" stroke="#0b0b10" strokeWidth="1" />
      <circle cx="-1.8" cy="-8.5" r=".9" fill="#ff5a4a" /><circle cx="1.8" cy="-8.5" r=".9" fill="#ff5a4a" />
    </g>
  );
}

export function House({ color, city, ghost }: { color: string; city?: boolean; ghost?: boolean }) {
  const o = ghost ? 0.62 : 1;
  return city ? (
    <g opacity={o} filter="url(#f-land)">
      <path d="M-13 9V-1h9v-6l6-5 6 5v6h5v16z" fill={color} stroke="#14141a" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M-4 -7l6-5 6 5" fill="none" stroke="#14141a" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="-2" y="2" width="4" height="7" fill="#14141a" opacity=".45" /><rect x="6" y="-1" width="3.4" height="3.4" fill="#fff" opacity=".65" />
    </g>
  ) : (
    <g opacity={o} filter="url(#f-land)">
      <path d="M-9 8V-1l9-8 9 8v9z" fill={color} stroke="#14141a" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="-2.3" y="1.5" width="4.6" height="6.5" fill="#14141a" opacity=".45" />
    </g>
  );
}
