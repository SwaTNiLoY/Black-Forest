import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { edgeEnds, hexCenter, hexCorners, hexKey, vertexPoint, type FogView, type GameView } from '@bf/shared';
import { ResourceIcon } from '../ui/icons';
import { BoardDefs, Cloud, HexTile, House, NumberToken, Robber, S, Ship } from './art';

export type PickKind = 'vertex' | 'edge' | 'hex';
export interface Highlights { vertices?: string[]; edges?: string[]; hexes?: string[] }
export interface Pending { kind: 'settlement' | 'city' | 'road' | 'robber'; id: string }
export interface BoardProps {
  view: GameView;
  colors: Record<string, string>;
  hl?: Highlights | null;
  pending?: Pending | null;
  pendingColor?: string;
  /** dice total just rolled: matching number tokens pulse */
  pulse?: number | null;
  onPick?: (kind: PickKind, id: string) => void;
}
export interface BoardHandle { project(t: { vertex?: string; hex?: string }): { x: number; y: number } | null }

const P = (v: string) => vertexPoint(v, S);
const C = (h: string) => hexCenter(h, S);
const pts = (list: Array<{ x: number; y: number }>) => list.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
interface VB { x: number; y: number; w: number; h: number }

function useBounds(view: GameView): VB {
  return useMemo(() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (p: { x: number; y: number }) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); };
    view.tiles.forEach((t) => hexCorners(hexKey(t.q, t.r)).forEach((c) => add(P(c))));
    view.fog.forEach((f) => f.hexes.forEach((h) => hexCorners(h).forEach((c) => add(P(c)))));
    if (!isFinite(x0)) return { x: -200, y: -200, w: 400, h: 400 };
    const pad = S * 0.5;
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.tiles.length, view.fog.length]);
}

export const Board = forwardRef<BoardHandle, BoardProps>(function Board({ view, colors, hl, pending, pendingColor = '#fff', pulse, onPick }, ref) {
  const home = useBounds(view);
  const [vb, setVb] = useState<VB>(home);
  const touched = useRef(false);
  useEffect(() => { if (!touched.current) setVb(home); }, [home]);
  const svgRef = useRef<SVGSVGElement>(null);

  useImperativeHandle(ref, () => ({
    project: (t) => {
      const svg = svgRef.current, m = svg?.getScreenCTM?.();
      if (!svg || !m) return null;
      const p = t.vertex ? P(t.vertex) : t.hex ? C(t.hex) : null; if (!p) return null;
      const pt = svg.createSVGPoint(); pt.x = p.x; pt.y = p.y; const r = pt.matrixTransform(m);
      return { x: r.x, y: r.y };
    },
  }));

  // ---- one-shot animations: new tiles fade in, fog lifts, new pieces pop / draw
  const now = Date.now();
  const seen = useRef<{ tiles: Set<string>; pieces: Set<string> } | null>(null);
  const flash = useRef(new Map<string, number>());
  const prevFog = useRef<FogView[]>(view.fog);
  const ghosts = useRef(new Map<string, { fog: FogView; until: number }>());
  const prevRobber = useRef(view.robber);
  const [, force] = useState(0);
  const pieceKeys = [
    ...view.players.flatMap((p) => p.roads.map((e) => `r:${e}`)),
    ...view.players.flatMap((p) => [...p.settlements.map((v) => `s:${v}`), ...p.cities.map((v) => `c:${v}`)]),
  ];
  if (seen.current) {
    for (const t of view.tiles) { const k = hexKey(t.q, t.r); if (!seen.current.tiles.has(k)) flash.current.set(k, now + 2200); }
    for (const k of pieceKeys) if (!seen.current.pieces.has(k)) flash.current.set(k, now + 1600);
  }
  for (const f of prevFog.current) if (!view.fog.some((x) => x.id === f.id) && !ghosts.current.has(f.id)) ghosts.current.set(f.id, { fog: f, until: now + 1900 });
  const hopUntil = useRef(0);
  if (prevRobber.current !== view.robber) { hopUntil.current = now + 1000; prevRobber.current = view.robber; }
  const hopping = hopUntil.current > now;
  useEffect(() => {
    seen.current = { tiles: new Set(view.tiles.map((t) => hexKey(t.q, t.r))), pieces: new Set(pieceKeys) };
    prevFog.current = view.fog;
    if (ghosts.current.size) { const id = setTimeout(() => { ghosts.current.clear(); force((n) => n + 1); }, 2000); return () => clearTimeout(id); }
  });
  const isFresh = (k: string) => (flash.current.get(k) ?? 0) > now;

  // ---- geometry
  const ports = useMemo(() => view.ports.map((p) => {
    const [a, b] = edgeEnds(p.edge).map(P) as [{ x: number; y: number }, { x: number; y: number }];
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let best = { x: m.x, y: m.y + 1 }, bd = Infinity;
    for (const t of view.tiles) { const c = C(hexKey(t.q, t.r)); const d = (c.x - m.x) ** 2 + (c.y - m.y) ** 2; if (d < bd) { bd = d; best = c; } }
    const dx = m.x - best.x, dy = m.y - best.y, len = Math.hypot(dx, dy) || 1;
    return { p, a, b, ship: { x: m.x + (dx / len) * S * 0.78, y: m.y + (dy / len) * S * 0.78 } };
  }), [view.ports, view.tiles]);

  // ---- pan / zoom (wheel, drag, pinch)
  const dragged = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ vb: VB; x: number; y: number; dist: number } | null>(null);
  const scaleOf = () => { const r = svgRef.current?.getBoundingClientRect(); return r && r.width ? Math.min(r.width / vb.w, r.height / vb.h) : 1; };
  const clampW = (w: number) => Math.min(home.w * 1.5, Math.max(home.w / 5, w));
  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    touched.current = true;
    setVb((v) => { const nw = clampW(v.w * factor), k = nw / v.w; const px = cx ?? v.x + v.w / 2, py = cy ?? v.y + v.h / 2; return { x: px - (px - v.x) * k, y: py - (py - v.y) * k, w: nw, h: v.h * k }; });
  };
  const toSvg = (cx: number, cy: number) => {
    const svg = svgRef.current, m = svg?.getScreenCTM?.();
    if (!svg || !m) return { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
    const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; const r = pt.matrixTransform(m.inverse()); return { x: r.x, y: r.y };
  };
  useEffect(() => {
    const el = svgRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const p = toSvg(e.clientX, e.clientY); zoomAt(e.deltaY > 0 ? 1.1 : 1 / 1.1, p.x, p.y); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });
  const down = (e: RPointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); dragged.current = false;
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
        const mid = toSvg((arr[0]!.x + arr[1]!.x) / 2, (arr[0]!.y + arr[1]!.y) / 2), nw = clampW(g.vb.w * (g.dist / d)), f = nw / g.vb.w;
        setVb({ x: mid.x - (mid.x - g.vb.x) * f, y: mid.y - (mid.y - g.vb.y) * f, w: nw, h: g.vb.h * f });
      }
      return;
    }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!dragged.current && Math.hypot(dx, dy) < 5) return;
    dragged.current = true; touched.current = true;
    const sc = scaleOf(); setVb({ ...g.vb, x: g.vb.x - dx / sc, y: g.vb.y - dy / sc });
  };
  const up = (e: RPointerEvent) => { pointers.current.delete(e.pointerId); if (!pointers.current.size) gesture.current = null; };
  const swallowClick = (e: React.MouseEvent) => { if (dragged.current) { e.stopPropagation(); dragged.current = false; } };

  const pick = (k: PickKind, id: string) => () => onPick?.(k, id);
  const big = { x: home.x - home.w, y: home.y - home.h, w: home.w * 3, h: home.h * 3 };
  const roadLine = (e: string) => {
    const [a, b] = edgeEnds(e).map(P) as [{ x: number; y: number }, { x: number; y: number }]; const sh = 0.12;
    return { x1: a.x + (b.x - a.x) * sh, y1: a.y + (b.y - a.y) * sh, x2: b.x - (b.x - a.x) * sh, y2: b.y - (b.y - a.y) * sh };
  };
  const rob = C(view.robber);
  const relCorners = (k: string, scale = 1) => { const c = C(k); return hexCorners(k).map((v) => { const p = P(v); return { x: (p.x - c.x) * scale, y: (p.y - c.y) * scale }; }); };

  return (
    <div className="board-wrap">
      <svg ref={svgRef} className="board-svg" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="img" aria-label="Black Forest game board"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={swallowClick}>
        <BoardDefs />
        <rect x={big.x} y={big.y} width={big.w} height={big.h} fill="url(#g-ocean)" />

        {/* shallow-water glow and beach */}
        <g filter="url(#f-blur4)" opacity=".75">
          {view.tiles.map((t) => { const k = hexKey(t.q, t.r), c = C(k); return <polygon key={k} transform={`translate(${c.x} ${c.y})`} points={pts(relCorners(k, 1.3))} fill="#9bd5f5" />; })}
        </g>
        {view.tiles.map((t) => { const k = hexKey(t.q, t.r), c = C(k); return <polygon key={`b${k}`} transform={`translate(${c.x} ${c.y})`} points={pts(relCorners(k, 1.1))} fill="#e9d6a0" stroke="#e9d6a0" strokeWidth="3" strokeLinejoin="round" />; })}

        {/* terrain */}
        {view.tiles.map((t) => {
          const k = hexKey(t.q, t.r), c = C(k), fresh = isFresh(k), rolled = pulse != null && t.number === pulse;
          return (
            <g key={k} transform={`translate(${c.x.toFixed(1)} ${c.y.toFixed(1)})`} data-hex={k} data-terrain={t.terrain}>
              <g className={fresh ? 'tile-in' : undefined}>
                <HexTile terrain={t.terrain} rel={relCorners(k)} q={t.q} r={t.r} />
                {rolled && <polygon points={pts(relCorners(k, 0.96))} className="hex-rolled" />}
                {t.number && <g opacity={view.robber === k ? 0.4 : 1} transform="translate(0 6)"><NumberToken n={t.number} hot={rolled} /></g>}
              </g>
            </g>
          );
        })}

        {/* ports: ship + wooden docks to the two shore vertices */}
        {ports.map(({ p, a, b, ship }) => (
          <g key={p.id} data-port={p.type}>
            <g stroke="#c98a37" strokeWidth="8" strokeLinecap="butt" fill="none" strokeDasharray="4 2.2">
              <line x1={a.x} y1={a.y} x2={ship.x + (a.x - ship.x) * 0.25} y2={ship.y + (a.y - ship.y) * 0.25} />
              <line x1={b.x} y1={b.y} x2={ship.x + (b.x - ship.x) * 0.25} y2={ship.y + (b.y - ship.y) * 0.25} />
            </g>
            <g transform={`translate(${ship.x} ${ship.y}) scale(1.05)`} className="ship">
              <Ship label={p.type === 'generic' ? '3:1' : '2:1'}>
                {p.type !== 'generic' && <g transform="translate(0 0) scale(.72)"><ResourceIconSvg r={p.type} /></g>}
              </Ship>
            </g>
          </g>
        ))}

        {/* fog of war: one cloud per hidden hex (land and sea look identical) */}
        {[...ghosts.current.values()].filter((g) => g.until > now).map((g) => (
          <g key={`ghost-${g.fog.id}`} className="fog-out" transform={`translate(${C(g.fog.hexes[0]!).x} ${C(g.fog.hexes[0]!).y})`}><Cloud seed={hash(g.fog.hexes[0]!)} /></g>
        ))}
        {view.fog.map((f) => { const h = f.hexes[0]!, c = C(h); return (
          <g key={f.id} data-fog={f.id} transform={`translate(${c.x} ${c.y})`}><g className="cloud-bob" style={{ animationDelay: `${-(hash(h) % 7)}s` }}><Cloud seed={hash(h)} /></g></g>
        ); })}

        {/* roads */}
        {view.players.flatMap((pl) => pl.roads.map((e) => { const l = roadLine(e), k = `r:${e}`; return (
          <g key={e} data-road={e} data-owner={pl.id} className={isFresh(k) ? 'road-in' : undefined}>
            <line {...l} pathLength={1} stroke="#14161c" strokeWidth="12" strokeLinecap="round" />
            <line {...l} pathLength={1} stroke={colors[pl.id]} strokeWidth="7.5" strokeLinecap="round" />
            <line {...l} pathLength={1} stroke="#fff" strokeOpacity=".28" strokeWidth="2" strokeLinecap="round" transform="translate(0 -1.5)" />
          </g>); }))}

        {/* buildings */}
        {view.players.flatMap((pl) => [
          ...pl.settlements.map((v) => ({ v, city: false, id: pl.id })), ...pl.cities.map((v) => ({ v, city: true, id: pl.id })),
        ]).map(({ v, city, id }) => { const p = P(v); return (
          <g key={`b${v}`} transform={`translate(${p.x} ${p.y})`} data-building={city ? 'city' : 'settlement'} data-owner={id}>
            <g className={isFresh(`${city ? 'c' : 's'}:${v}`) ? 'pop-in' : undefined}><House color={colors[id]!} city={city} /></g>
          </g>); })}

        {/* robber glides to its new hex with a little hop */}
        <g className="robber-pos" data-robber={view.robber} transform={`translate(${rob.x - 27} ${rob.y + 14})`} style={{ transform: `translate(${rob.x - 27}px, ${rob.y + 14}px)` }}>
          <g className={hopping ? 'robber-hop' : undefined} key={view.robber}><Robber /></g>
        </g>

        {/* interaction layers */}
        {hl?.hexes?.map((h) => { const c = C(h); return (
          <g key={h} transform={`translate(${c.x} ${c.y})`} className="hl-hex" data-pick="hex" data-id={h} onClick={pick('hex', h)}><polygon points={pts(relCorners(h, 0.97))} /></g>); })}
        {hl?.edges?.map((e) => { const l = roadLine(e); return (
          <g key={e} className="hl-edge" data-pick="edge" data-id={e} onClick={pick('edge', e)}>
            <line {...l} className="hl-edge-line" strokeWidth="9" strokeLinecap="round" />
            <line {...l} stroke="transparent" strokeWidth="28" strokeLinecap="round" />
          </g>); })}
        {hl?.vertices?.map((v) => { const p = P(v); return (
          <g key={v} transform={`translate(${p.x} ${p.y})`} className="hl-vertex" data-pick="vertex" data-id={v} onClick={pick('vertex', v)}>
            <circle r="11" className="hl-pulse" /><circle r="22" fill="transparent" />
          </g>); })}

        {/* placement preview */}
        {pending?.kind === 'road' && (() => { const l = roadLine(pending.id); return <g opacity=".8" pointerEvents="none"><line {...l} stroke="#14161c" strokeWidth="12" strokeLinecap="round" /><line {...l} stroke={pendingColor} strokeWidth="7.5" strokeLinecap="round" /></g>; })()}
        {(pending?.kind === 'settlement' || pending?.kind === 'city') && (() => { const p = P(pending.id); return <g transform={`translate(${p.x} ${p.y})`} pointerEvents="none" className="ghost-bob"><House color={pendingColor} city={pending.kind === 'city'} ghost /></g>; })()}
        {pending?.kind === 'robber' && (() => { const c = C(pending.id); return <g transform={`translate(${c.x - 27} ${c.y + 14})`} opacity=".7" pointerEvents="none"><Robber /></g>; })()}
      </svg>
      <div className="zoom-ctl">
        <button aria-label="Zoom in" onClick={() => zoomAt(1 / 1.25)}>+</button>
        <button aria-label="Zoom out" onClick={() => zoomAt(1.25)}>−</button>
        <button aria-label="Reset view" onClick={() => { touched.current = false; setVb(home); }}>⌂</button>
      </div>
    </div>
  );
});

/** resource icon as raw svg group (for use inside the board svg) */
function ResourceIconSvg({ r }: { r: 'wood' | 'brick' | 'sheep' | 'wheat' | 'ore' }) {
  const paths: Record<string, JSX.Element> = {
    wood: <g><path d="M12 1l7 9h-4l5 7H4l5-7H5z" fill="#6b2d2d" /><rect x="11" y="17" width="2" height="5" fill="#6b2d2d" /></g>,
    brick: <g><rect x="3" y="6" width="18" height="12" fill="#7a2f2f" /><path d="M3 12h18M9 6v6M15 12v6" stroke="#fff" strokeWidth="1.4" /></g>,
    sheep: <g fill="#7a2f2f"><circle cx="9" cy="11" r="5" /><circle cx="15" cy="11" r="5" /><circle cx="19" cy="13" r="3" /></g>,
    wheat: <g fill="#7a2f2f"><path d="M12 22V6" stroke="#7a2f2f" strokeWidth="2" /><ellipse cx="12" cy="6" rx="2.6" ry="4" /><ellipse cx="8" cy="12" rx="2.4" ry="3.6" /><ellipse cx="16" cy="12" rx="2.4" ry="3.6" /></g>,
    ore: <path d="M3 18l5-11 4 5 3-7 6 13z" fill="#7a2f2f" />,
  };
  return paths[r]!;
}
