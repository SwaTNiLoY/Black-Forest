import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { edgeEnds, hexCenter, hexCorners, hexKey, parseHex, vertexPoint, type FogView, type GameView } from '@bf/shared';
import { ResourceIcon } from '../ui/icons';
import { BoardDefs, House, NumberToken, Robber, S, TERRAIN_FILL, TerrainArt } from './art';

export type PickKind = 'vertex' | 'edge' | 'hex';
export interface Highlights { vertices?: string[]; edges?: string[]; hexes?: string[] }
export interface Pending { kind: 'settlement' | 'city' | 'road' | 'robber'; id: string }
export interface BoardProps {
  view: GameView;
  colors: Record<string, string>;
  hl?: Highlights | null;
  pending?: Pending | null;
  pendingColor?: string;
  onPick?: (kind: PickKind, id: string) => void;
}

const P = (v: string) => vertexPoint(v, S);
const C = (h: string) => hexCenter(h, S);
const pts = (list: Array<{ x: number; y: number }>) => list.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

interface VB { x: number; y: number; w: number; h: number }

function useBounds(view: GameView): VB {
  return useMemo(() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (p: { x: number; y: number }) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); };
    view.tiles.forEach((t) => hexCorners(hexKey(t.q, t.r)).forEach((c) => add(P(c))));
    view.fog.forEach((f) => f.hexes.forEach((h) => hexCorners(h).forEach((c) => add(P(c)))));
    view.lanes.forEach((e) => edgeEnds(e).forEach((v) => add(P(v))));
    if (!isFinite(x0)) return { x: -200, y: -200, w: 400, h: 400 };
    const pad = S * 1.3;
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  }, [view.tiles, view.fog, view.lanes]);
}

function Clouds({ fog, fading }: { fog: FogView; fading?: boolean }) {
  const centers = fog.hexes.map(C);
  const cx = centers.reduce((a, c) => a + c.x, 0) / centers.length, cy = centers.reduce((a, c) => a + c.y, 0) / centers.length;
  return (
    <g className={fading ? 'fog fog-out' : 'fog'} data-fog={fog.id}>
      <g filter="url(#f-blur)" opacity=".95">
        {fog.hexes.map((h, i) => { const c = C(h); return <circle key={h} cx={c.x} cy={c.y} r={S * (0.82 + (i % 3) * 0.04)} fill="#d9e2e9" />; })}
      </g>
      {fog.hexes.map((h) => {
        const c = C(h), r = (hash(h) % 7) / 7;
        return (
          <g key={h} className="cloud-puff" style={{ animationDelay: `${-(hash(h) % 9)}s` }}>
            <circle cx={c.x - 16 + r * 8} cy={c.y - 6} r={S * 0.38} fill="url(#g-cloud)" opacity=".95" />
            <circle cx={c.x + 14} cy={c.y + 8 - r * 6} r={S * 0.33} fill="url(#g-cloud)" opacity=".95" />
            <circle cx={c.x - 4} cy={c.y + 16} r={S * 0.3} fill="#eef3f7" opacity=".9" />
          </g>
        );
      })}
      <text x={cx} y={cy + 12} textAnchor="middle" fontSize="38" fontWeight="800" fontFamily="Georgia, serif" fill="#6f8798" opacity=".75">?</text>
    </g>
  );
}

export function Board({ view, colors, hl, pending, pendingColor = '#fff', onPick }: BoardProps) {
  const home = useBounds(view);
  const [vb, setVb] = useState<VB>(home);
  const touched = useRef(false);
  useEffect(() => { if (!touched.current) setVb(home); }, [home]);
  const svgRef = useRef<SVGSVGElement>(null);

  // --- reveal animations (tiles fade in, clouds lift)
  const seen = useRef<Set<string> | null>(null);
  const flash = useRef(new Map<string, number>());
  const prevFog = useRef<FogView[]>(view.fog);
  const ghosts = useRef(new Map<string, { fog: FogView; until: number }>());
  const [, force] = useState(0);
  const now = Date.now();
  if (seen.current) for (const t of view.tiles) { const k = hexKey(t.q, t.r); if (!seen.current.has(k)) flash.current.set(k, now + 2200); }
  for (const f of prevFog.current) if (!view.fog.some((x) => x.id === f.id) && !ghosts.current.has(f.id)) ghosts.current.set(f.id, { fog: f, until: now + 1800 });
  useEffect(() => {
    seen.current = new Set(view.tiles.map((t) => hexKey(t.q, t.r)));
    prevFog.current = view.fog;
    if (ghosts.current.size) { const id = setTimeout(() => { ghosts.current.clear(); force((n) => n + 1); }, 1900); return () => clearTimeout(id); }
  }, [view.tiles, view.fog]);

  // --- geometry derived from the view
  const landVerts = useMemo(() => new Set(view.tiles.flatMap((t) => hexCorners(hexKey(t.q, t.r)))), [view.tiles]);
  const ports = useMemo(() => view.ports.map((p) => {
    const [a, b] = edgeEnds(p.edge).map(P) as [{ x: number; y: number }, { x: number; y: number }];
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let best = { x: m.x, y: m.y + 1 }, bd = Infinity;
    for (const t of view.tiles) { const c = C(hexKey(t.q, t.r)); const d = (c.x - m.x) ** 2 + (c.y - m.y) ** 2; if (d < bd) { bd = d; best = c; } }
    const dx = m.x - best.x, dy = m.y - best.y, len = Math.hypot(dx, dy) || 1;
    return { p, a, b, badge: { x: m.x + (dx / len) * S * 0.7, y: m.y + (dy / len) * S * 0.7 } };
  }), [view.ports, view.tiles]);
  const fogLane = useMemo(() => new Set(view.fog.flatMap((f) => f.bridgeEdges)), [view.fog]);
  const questionMarks = useMemo(() => view.fog.map((f) => {
    const [e1, e2] = f.bridgeEdges.map(edgeEnds) as [[string, string], [string, string]];
    const mid = e1.find((v) => e2.includes(v));
    const end = [...e1, ...e2].find((v) => v !== mid && !landVerts.has(v));
    return end ? { id: f.id, at: P(end) } : null;
  }).filter(Boolean) as Array<{ id: string; at: { x: number; y: number } }>, [view.fog, landVerts]);

  // --- pan / zoom
  const dragged = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ vb: VB; x: number; y: number; dist: number } | null>(null);
  const scaleOf = () => { const r = svgRef.current?.getBoundingClientRect(); return r && r.width ? Math.min(r.width / vb.w, r.height / vb.h) : 1; };
  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    touched.current = true;
    setVb((v) => {
      const nw = Math.min(home.w * 1.6, Math.max(home.w / 5, v.w * factor)), k = nw / v.w;
      const px = cx ?? v.x + v.w / 2, py = cy ?? v.y + v.h / 2;
      return { x: px - (px - v.x) * k, y: py - (py - v.y) * k, w: nw, h: v.h * k };
    });
  };
  const toSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current; const m = svg?.getScreenCTM?.();
    if (!svg || !m) return { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
    const pt = svg.createSVGPoint(); pt.x = clientX; pt.y = clientY;
    const r = pt.matrixTransform(m.inverse()); return { x: r.x, y: r.y };
  };
  useEffect(() => {
    const el = svgRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const p = toSvg(e.clientX, e.clientY); zoomAt(e.deltaY > 0 ? 1.12 : 1 / 1.12, p.x, p.y); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });
  const down = (e: RPointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragged.current = false;
    const arr = [...pointers.current.values()];
    gesture.current = { vb, x: arr[0]!.x, y: arr[0]!.y, dist: arr.length > 1 ? Math.hypot(arr[0]!.x - arr[1]!.x, arr[0]!.y - arr[1]!.y) : 0 };
  };
  const move = (e: RPointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const arr = [...pointers.current.values()], g = gesture.current;
    if (arr.length >= 2) {
      const d = Math.hypot(arr[0]!.x - arr[1]!.x, arr[0]!.y - arr[1]!.y);
      if (g.dist > 0) {
        dragged.current = true; touched.current = true;
        const k = g.dist / d, mid = toSvg((arr[0]!.x + arr[1]!.x) / 2, (arr[0]!.y + arr[1]!.y) / 2);
        const nw = Math.min(home.w * 1.6, Math.max(home.w / 5, g.vb.w * k)), f = nw / g.vb.w;
        setVb({ x: mid.x - (mid.x - g.vb.x) * f, y: mid.y - (mid.y - g.vb.y) * f, w: nw, h: g.vb.h * f });
      }
      return;
    }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!dragged.current && Math.hypot(dx, dy) < 5) return;
    dragged.current = true; touched.current = true;
    const sc = scaleOf();
    setVb({ ...g.vb, x: g.vb.x - dx / sc, y: g.vb.y - dy / sc });
  };
  const up = (e: RPointerEvent) => { pointers.current.delete(e.pointerId); if (!pointers.current.size) gesture.current = null; };
  const swallowClick = (e: React.MouseEvent) => { if (dragged.current) { e.stopPropagation(); dragged.current = false; } };

  const pick = (k: PickKind, id: string) => () => onPick?.(k, id);
  const bigW = home.w * 4, bigH = home.h * 4, bx = home.x - home.w * 1.5, by = home.y - home.h * 1.5;
  const roadLine = (e: string) => { const [a, b] = edgeEnds(e).map(P) as [{ x: number; y: number }, { x: number; y: number }]; const sh = 0.14;
    return { x1: a.x + (b.x - a.x) * sh, y1: a.y + (b.y - a.y) * sh, x2: b.x - (b.x - a.x) * sh, y2: b.y - (b.y - a.y) * sh }; };

  return (
    <div className="board-wrap">
      <svg ref={svgRef} className="board-svg" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="img" aria-label="Black Forest game board"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={swallowClick}>
        <BoardDefs />
        <rect x={bx} y={by} width={bigW} height={bigH} fill="url(#g-ocean)" />
        <rect x={bx} y={by} width={bigW} height={bigH} fill="url(#p-waves)" />

        {/* beaches */}
        <g filter="url(#f-land)">
          {view.tiles.map((t) => { const k = hexKey(t.q, t.r), c = C(k); const cs = hexCorners(k).map((v) => { const p = P(v); return { x: c.x + (p.x - c.x) * 1.08, y: c.y + (p.y - c.y) * 1.08 }; });
            return <polygon key={k} points={pts(cs)} fill="#ead9a0" stroke="#ead9a0" strokeWidth="4" strokeLinejoin="round" />; })}
        </g>

        {/* terrain */}
        {view.tiles.map((t) => {
          const k = hexKey(t.q, t.r), c = C(k);
          const rel = hexCorners(k).map((v) => { const p = P(v); return { x: p.x - c.x, y: p.y - c.y }; });
          const fresh = (flash.current.get(k) ?? 0) > now;
          return (
            <g key={k} transform={`translate(${c.x.toFixed(1)} ${c.y.toFixed(1)})`} data-hex={k} data-terrain={t.terrain}>
              <g className={fresh ? 'tile-in' : undefined}>
                <polygon points={pts(rel)} fill={TERRAIN_FILL[t.terrain]} stroke="#0b2214" strokeOpacity=".55" strokeWidth="1.6" strokeLinejoin="round" />
                <TerrainArt terrain={t.terrain} q={t.q} r={t.r} />
                {t.number && <g opacity={view.robber === k ? 0.45 : 1}><NumberToken n={t.number} /></g>}
              </g>
            </g>
          );
        })}

        {/* ports */}
        {ports.map(({ p, a, b, badge }) => (
          <g key={p.id} data-port={p.type}>
            <path d={`M${a.x} ${a.y}L${badge.x} ${badge.y}L${b.x} ${b.y}`} stroke="#8a5f2c" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx={badge.x} cy={badge.y} r="17" fill="#17415e" stroke="#e7c36a" strokeWidth="2" filter="url(#f-land)" />
            {p.type === 'generic'
              ? <text x={badge.x} y={badge.y + 5} textAnchor="middle" fontSize="13" fontWeight="800" fill="#f4e7bf" fontFamily="Georgia, serif">3:1</text>
              : <><g transform={`translate(${badge.x - 9} ${badge.y - 14})`}><ResourceIcon r={p.type} size={18} /></g><text x={badge.x} y={badge.y + 12} textAnchor="middle" fontSize="10" fontWeight="800" fill="#f4e7bf">2:1</text></>}
          </g>
        ))}

        {/* fog of war */}
        {[...ghosts.current.values()].filter((g) => g.until > now).map((g) => <Clouds key={`ghost-${g.fog.id}`} fog={g.fog} fading />)}
        {view.fog.map((f) => <Clouds key={f.id} fog={f} />)}

        {/* sea lanes */}
        {view.lanes.map((e) => {
          const [a, b] = edgeEnds(e).map(P) as [{ x: number; y: number }, { x: number; y: number }];
          const hidden = fogLane.has(e);
          return <line key={e} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={hidden ? 'lane lane-hidden' : 'lane'} data-lane={e} />;
        })}
        {questionMarks.map((q) => (
          <g key={q.id} transform={`translate(${q.at.x} ${q.at.y})`} className="lane-q" filter="url(#f-glow)">
            <circle r="11" fill="#0f3a57" stroke="#bfe9ff" strokeWidth="2" /><text y="5" textAnchor="middle" fontSize="15" fontWeight="800" fill="#e6f6ff">?</text>
          </g>
        ))}

        {/* roads */}
        {view.players.flatMap((pl) => pl.roads.map((e) => { const l = roadLine(e); return (
          <g key={e} data-road={e} data-owner={pl.id}>
            <line {...l} stroke="#10131a" strokeWidth="11" strokeLinecap="round" />
            <line {...l} stroke={colors[pl.id]} strokeWidth="6.5" strokeLinecap="round" />
          </g>); }))}

        {/* buildings */}
        {view.players.flatMap((pl) => [
          ...pl.settlements.map((v) => ({ v, city: false, id: pl.id })),
          ...pl.cities.map((v) => ({ v, city: true, id: pl.id })),
        ]).map(({ v, city, id }) => { const p = P(v); return (
          <g key={`b${v}`} transform={`translate(${p.x} ${p.y})`} data-building={city ? 'city' : 'settlement'} data-owner={id}>
            <House color={colors[id]!} city={city} />
          </g>); })}

        {/* robber */}
        {(() => { const c = C(view.robber); return <g transform={`translate(${c.x} ${c.y - 6})`} data-robber={view.robber}><Robber /></g>; })()}

        {/* interaction layers */}
        {hl?.hexes?.map((h) => { const c = C(h); const rel = hexCorners(h).map((v) => { const p = P(v); return { x: p.x - c.x, y: p.y - c.y }; });
          return <g key={h} transform={`translate(${c.x} ${c.y})`} className="hl-hex" data-pick="hex" data-id={h} onClick={pick('hex', h)}><polygon points={pts(rel)} /></g>; })}
        {hl?.edges?.map((e) => { const l = roadLine(e); return (
          <g key={e} className="hl-edge" data-pick="edge" data-id={e} onClick={pick('edge', e)}>
            <line {...l} className="hl-edge-line" strokeWidth="7" strokeLinecap="round" />
            <line {...l} stroke="transparent" strokeWidth="26" strokeLinecap="round" />
          </g>); })}
        {hl?.vertices?.map((v) => { const p = P(v); return (
          <g key={v} transform={`translate(${p.x} ${p.y})`} className="hl-vertex" data-pick="vertex" data-id={v} onClick={pick('vertex', v)}>
            <circle r="11" className="hl-pulse" /><circle r="22" fill="transparent" />
          </g>); })}

        {/* placement preview */}
        {pending?.kind === 'road' && (() => { const l = roadLine(pending.id); return <g opacity=".75" pointerEvents="none"><line {...l} stroke="#10131a" strokeWidth="11" strokeLinecap="round" /><line {...l} stroke={pendingColor} strokeWidth="6.5" strokeLinecap="round" /></g>; })()}
        {(pending?.kind === 'settlement' || pending?.kind === 'city') && (() => { const p = P(pending.id); return <g transform={`translate(${p.x} ${p.y})`} pointerEvents="none"><House color={pendingColor} city={pending.kind === 'city'} ghost /></g>; })()}
        {pending?.kind === 'robber' && (() => { const c = C(pending.id); return <g transform={`translate(${c.x} ${c.y - 6})`} opacity=".7" pointerEvents="none"><Robber /></g>; })()}
      </svg>
      <div className="zoom-ctl">
        <button aria-label="Zoom in" onClick={() => zoomAt(1 / 1.25)}>+</button>
        <button aria-label="Zoom out" onClick={() => zoomAt(1.25)}>−</button>
        <button aria-label="Reset view" onClick={() => { touched.current = false; setVb(home); }}>⌂</button>
      </div>
    </div>
  );
}
export { parseHex };
