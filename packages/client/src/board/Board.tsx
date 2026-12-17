import { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { edgeEnds, hexCenter, hexCorners, hexKey, vertexPoint, type FogView, type GameView, type PlayerState, type Tile } from '@bf/shared';
import { BoardDefs, Cloud, HexTile, House, NumberToken, Robber, RoadBar, S, Ship } from './art';

export type PickKind = 'vertex' | 'edge' | 'hex';
export interface Highlights { vertices?: string[]; /** your settlements that can be upgraded */ cityVertices?: string[]; edges?: string[]; hexes?: string[] }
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
const relCorners = (k: string, scale = 1) => { const c = C(k); return hexCorners(k).map((v) => { const p = P(v); return { x: (p.x - c.x) * scale, y: (p.y - c.y) * scale }; }); };
interface VB { x: number; y: number; w: number; h: number }
const fmt = (v: VB) => `${v.x.toFixed(1)} ${v.y.toFixed(1)} ${v.w.toFixed(1)} ${v.h.toFixed(1)}`;

/** Remembers which keys were present on the previous render so newly arrived ones can play a one-shot animation. */
function useFresh(keys: string[], ms: number) {
  const seen = useRef<Set<string> | null>(null);
  const until = useRef(new Map<string, number>());
  const now = Date.now();
  if (seen.current) for (const k of keys) if (!seen.current.has(k)) until.current.set(k, now + ms);
  useEffect(() => { seen.current = new Set(keys); });
  return (k: string) => (until.current.get(k) ?? 0) > now;
}

/* ---------------------------------------------------------------- layers (memoised: they only redraw when their own data changes) */
const TilesLayer = memo(function TilesLayer({ tiles, robber, pulse }: { tiles: Tile[]; robber: string; pulse?: number | null }) {
  const isFresh = useFresh(tiles.map((t) => hexKey(t.q, t.r)), 2200);
  return (
    <>
      <g>{tiles.map((t) => { const k = hexKey(t.q, t.r), c = C(k); return <polygon key={`g${k}`} transform={`translate(${c.x} ${c.y})`} points={pts(relCorners(k, 1.3))} fill="#7fbbe6" opacity=".5" />; })}</g>
      <g>{tiles.map((t) => { const k = hexKey(t.q, t.r), c = C(k); return <polygon key={`g2${k}`} transform={`translate(${c.x} ${c.y})`} points={pts(relCorners(k, 1.18))} fill="#a9d8f4" opacity=".65" />; })}</g>
      <g>{tiles.map((t) => { const k = hexKey(t.q, t.r), c = C(k); return <polygon key={`b${k}`} transform={`translate(${c.x} ${c.y})`} points={pts(relCorners(k, 1.1))} fill="#e9d6a0" stroke="#e9d6a0" strokeWidth="3" strokeLinejoin="round" />; })}</g>
      {tiles.map((t) => {
        const k = hexKey(t.q, t.r), c = C(k), rolled = pulse != null && t.number === pulse;
        return (
          <g key={k} transform={`translate(${Math.round(c.x * 10) / 10} ${Math.round(c.y * 10) / 10})`} data-hex={k} data-terrain={t.terrain}>
            <g className={isFresh(k) ? 'tile-in' : undefined}>
              <HexTile terrain={t.terrain} rel={relCorners(k)} q={t.q} r={t.r} />
              {rolled && <polygon points={pts(relCorners(k, 0.96))} className="hex-rolled" />}
              {t.number && <g opacity={robber === k ? 0.4 : 1} transform="translate(0 22)"><NumberToken n={t.number} hot={rolled} /></g>}
            </g>
          </g>
        );
      })}
    </>
  );
});

const PortsLayer = memo(function PortsLayer({ ports, tiles }: { ports: GameView['ports']; tiles: Tile[] }) {
  const list = useMemo(() => ports.map((p) => {
    const [a, b] = edgeEnds(p.edge).map(P) as [{ x: number; y: number }, { x: number; y: number }];
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let best = { x: m.x, y: m.y + 1 }, bd = Infinity;
    for (const t of tiles) { const c = C(hexKey(t.q, t.r)); const d = (c.x - m.x) ** 2 + (c.y - m.y) ** 2; if (d < bd) { bd = d; best = c; } }
    const dx = m.x - best.x, dy = m.y - best.y, len = Math.hypot(dx, dy) || 1;
    // with extra ports on a water hex, ships sit closer to their own shore edge so neighbours do not pile up in the middle
    const off = ports.length > 6 ? 0.3 : 0.78;
    return { p, a, b, ship: { x: m.x + (dx / len) * S * off, y: m.y + (dy / len) * S * off } };
  }), [ports, tiles]);
  const crowded = ports.length > 6;
  return (
    <>
      {list.map(({ p, a, b, ship }) => (
        <g key={p.id} data-port={p.type}>
          <g stroke="#c98a37" strokeWidth="8" strokeLinecap="butt" fill="none" strokeDasharray="4 2.2">
            <line x1={a.x} y1={a.y} x2={ship.x + (a.x - ship.x) * 0.25} y2={ship.y + (a.y - ship.y) * 0.25} />
            <line x1={b.x} y1={b.y} x2={ship.x + (b.x - ship.x) * 0.25} y2={ship.y + (b.y - ship.y) * 0.25} />
          </g>
          <g transform={`translate(${ship.x} ${ship.y}) scale(${crowded ? 0.9 : 1.05})`} className="ship"><Ship ratio={p.type === 'generic' ? '3:1' : '2:1'} res={p.type === 'generic' ? undefined : p.type} /></g>
        </g>
      ))}
    </>
  );
});

const FogLayer = memo(function FogLayer({ fog }: { fog: FogView[] }) {
  const prev = useRef<FogView[]>(fog);
  const ghosts = useRef(new Map<string, { fog: FogView; until: number }>());
  const [, force] = useState(0);
  const now = Date.now();
  for (const f of prev.current) if (!fog.some((x) => x.id === f.id) && !ghosts.current.has(f.id)) ghosts.current.set(f.id, { fog: f, until: now + 1900 });
  useEffect(() => {
    prev.current = fog;
    if (ghosts.current.size) { const id = setTimeout(() => { ghosts.current.clear(); force((n) => n + 1); }, 2000); return () => clearTimeout(id); }
  });
  return (
    <>
      {[...ghosts.current.values()].filter((g) => g.until > now).map((g) => { const c = C(g.fog.hexes[0]!); return <g key={`ghost-${g.fog.id}`} className="fog-out" transform={`translate(${c.x} ${c.y})`}><Cloud seed={hash(g.fog.hexes[0]!)} /></g>; })}
      <g className="fog-drift">{fog.map((f) => { const h = f.hexes[0]!, c = C(h); return (
        <g key={f.id} data-fog={f.id} transform={`translate(${c.x} ${c.y})`}><Cloud seed={hash(h)} /></g>
      ); })}</g>
    </>
  );
});

const roadLine = (e: string) => {
  const [a, b] = edgeEnds(e).map(P) as [{ x: number; y: number }, { x: number; y: number }]; const sh = 0.12;
  return { x1: a.x + (b.x - a.x) * sh, y1: a.y + (b.y - a.y) * sh, x2: b.x - (b.x - a.x) * sh, y2: b.y - (b.y - a.y) * sh };
};

const PiecesLayer = memo(function PiecesLayer({ players, colors }: { players: GameView['players']; colors: Record<string, string> }) {
  const keys = useMemo(() => [
    ...players.flatMap((p: PlayerState | GameView['players'][number]) => p.roads.map((e) => `r:${e}`)),
    ...players.flatMap((p) => [...p.settlements.map((v) => `s:${v}`), ...p.cities.map((v) => `c:${v}`)]),
  ], [players]);
  const isFresh = useFresh(keys, 1600);
  return (
    <>
      {players.flatMap((pl) => pl.roads.map((e) => { const l = roadLine(e); return (
        <g key={e} data-road={e} data-owner={pl.id} className={isFresh(`r:${e}`) ? 'road-in' : undefined}><RoadBar {...l} color={colors[pl.id]!} /></g>); }))}
      {players.flatMap((pl) => [...pl.settlements.map((v) => ({ v, city: false, id: pl.id })), ...pl.cities.map((v) => ({ v, city: true, id: pl.id }))]).map(({ v, city, id }) => {
        const p = P(v); return (
          <g key={`b${v}`} transform={`translate(${p.x} ${p.y})`} data-building={city ? 'city' : 'settlement'} data-owner={id}>
            <g className={isFresh(`${city ? 'c' : 's'}:${v}`) ? 'pop-in' : undefined}><g transform="scale(1.3)"><House color={colors[id]!} city={city} /></g></g>
          </g>); })}
    </>
  );
});

/* ---------------------------------------------------------------- the board */
export const Board = memo(forwardRef<BoardHandle, BoardProps>(function Board({ view, colors, hl, pending, pendingColor = '#fff', pulse, onPick }, ref) {
  const home = useMemo<VB>(() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (p: { x: number; y: number }) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); };
    view.tiles.forEach((t) => hexCorners(hexKey(t.q, t.r)).forEach((c) => add(P(c))));
    view.fog.forEach((f) => f.hexes.forEach((h) => hexCorners(h).forEach((c) => add(P(c)))));
    if (!isFinite(x0)) return { x: -200, y: -200, w: 400, h: 400 };
    const pad = S * 0.5;
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.tiles.length, view.fog.length]);

  // The viewBox is driven straight on the DOM node while panning/zooming: no React re-render per pointer move.
  const svgRef = useRef<SVGSVGElement>(null);
  const vbRef = useRef<VB>(home);
  const initial = useRef(fmt(home)).current;
  const touched = useRef(false);
  const apply = (v: VB) => { vbRef.current = v; svgRef.current?.setAttribute('viewBox', fmt(v)); };
  useEffect(() => { if (!touched.current) apply(home); }, [home]);

  useImperativeHandle(ref, () => ({
    project: (t) => {
      const svg = svgRef.current, m = svg?.getScreenCTM?.();
      if (!svg || !m) return null;
      const p = t.vertex ? P(t.vertex) : t.hex ? C(t.hex) : null; if (!p) return null;
      const pt = svg.createSVGPoint(); pt.x = p.x; pt.y = p.y; const r = pt.matrixTransform(m);
      return { x: r.x, y: r.y };
    },
  }));

  const prevRobber = useRef(view.robber);
  const hopUntil = useRef(0);
  const now = Date.now();
  if (prevRobber.current !== view.robber) { hopUntil.current = now + 1000; prevRobber.current = view.robber; }
  const hopping = hopUntil.current > now;

  const dragged = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ vb: VB; x: number; y: number; dist: number } | null>(null);
  const clampW = (w: number) => Math.min(home.w * 1.5, Math.max(home.w / 5, w));
  const toSvg = (cx: number, cy: number) => {
    const svg = svgRef.current, m = svg?.getScreenCTM?.(), v = vbRef.current;
    if (!svg || !m) return { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; const r = pt.matrixTransform(m.inverse()); return { x: r.x, y: r.y };
  };
  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    touched.current = true;
    const v = vbRef.current, nw = clampW(v.w * factor), k = nw / v.w, px = cx ?? v.x + v.w / 2, py = cy ?? v.y + v.h / 2;
    apply({ x: px - (px - v.x) * k, y: py - (py - v.y) * k, w: nw, h: v.h * k });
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
    gesture.current = { vb: vbRef.current, x: arr[0]!.x, y: arr[0]!.y, dist: arr.length > 1 ? Math.hypot(arr[0]!.x - arr[1]!.x, arr[0]!.y - arr[1]!.y) : 0 };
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
        apply({ x: mid.x - (mid.x - g.vb.x) * f, y: mid.y - (mid.y - g.vb.y) * f, w: nw, h: g.vb.h * f });
      }
      return;
    }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!dragged.current && Math.hypot(dx, dy) < 5) return;
    dragged.current = true; touched.current = true;
    const r = svgRef.current?.getBoundingClientRect(), sc = r && r.width ? Math.min(r.width / g.vb.w, r.height / g.vb.h) : 1;
    apply({ ...g.vb, x: g.vb.x - dx / sc, y: g.vb.y - dy / sc });
  };
  const up = (e: RPointerEvent) => { pointers.current.delete(e.pointerId); if (!pointers.current.size) gesture.current = null; };
  const swallowClick = (e: React.MouseEvent) => { if (dragged.current) { e.stopPropagation(); dragged.current = false; } };

  const pick = (k: PickKind, id: string) => () => onPick?.(k, id);
  const big = { x: home.x - home.w, y: home.y - home.h, w: home.w * 3, h: home.h * 3 };
  const rob = C(view.robber);

  return (
    <div className="board-wrap">
      <svg ref={svgRef} className="board-svg" viewBox={initial} role="img" aria-label="Black Forest game board" shapeRendering="geometricPrecision"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={swallowClick}>
        <BoardDefs />
        <rect x={big.x} y={big.y} width={big.w} height={big.h} fill="url(#g-ocean)" />
        <TilesLayer tiles={view.tiles} robber={view.robber} pulse={pulse} />
        <PortsLayer ports={view.ports} tiles={view.tiles} />
        <FogLayer fog={view.fog} />
        <PiecesLayer players={view.players} colors={colors} />

        {/* robber glides to its new hex with a little hop */}
        <g className="robber-pos" data-robber={view.robber} transform={`translate(${rob.x - 27} ${rob.y + 14})`} style={{ transform: `translate(${rob.x - 27}px, ${rob.y + 14}px)` }}>
          <g className={hopping ? 'robber-hop' : undefined} key={view.robber}><Robber /></g>
        </g>

        {hl?.hexes?.map((h) => { const c = C(h); return (
          <g key={h} transform={`translate(${c.x} ${c.y})`} className="hl-hex" data-pick="hex" data-id={h} onClick={pick('hex', h)}><polygon points={pts(relCorners(h, 0.97))} /></g>); })}
        {hl?.edges?.map((e) => { const l = roadLine(e); return (
          <g key={e} className="hl-edge" data-pick="edge" data-id={e} onClick={pick('edge', e)}>
            <line {...l} className="hl-edge-line" strokeWidth="9" strokeLinecap="round" />
            <line {...l} stroke="transparent" strokeWidth="28" strokeLinecap="round" />
          </g>); })}
        {hl?.vertices?.map((v) => { const p = P(v); return (
          <g key={v} transform={`translate(${p.x} ${p.y})`} className="hl-vertex" data-pick="vertex" data-id={v} onClick={pick('vertex', v)}>
            <circle r="11" className="hl-pulse" /><g className="spot-ghost" transform="scale(1.3)"><House color={pendingColor} ghost /></g><circle r="22" fill="transparent" />
          </g>); })}
        {hl?.cityVertices?.map((v) => { const p = P(v); return (
          <g key={`c${v}`} transform={`translate(${p.x} ${p.y})`} className="hl-vertex hl-city" data-pick="vertex" data-id={v} data-city onClick={pick('vertex', v)}>
            <circle r="17" className="hl-pulse city" /><g className="spot-ghost" transform="scale(1.3)"><House color={pendingColor} city ghost /></g><circle r="24" fill="transparent" />
          </g>); })}
        {pending?.kind === 'road' && (() => { const l = roadLine(pending.id); return <g pointerEvents="none"><RoadBar {...l} color={pendingColor} ghost /></g>; })()}
        {(pending?.kind === 'settlement' || pending?.kind === 'city') && (() => { const p = P(pending.id); return <g transform={`translate(${p.x} ${p.y})`} pointerEvents="none" className="ghost-bob"><g transform="scale(1.3)"><House color={pendingColor} city={pending.kind === 'city'} ghost /></g></g>; })()}
        {pending?.kind === 'robber' && (() => { const c = C(pending.id); return <g transform={`translate(${c.x - 27} ${c.y + 14})`} opacity=".7" pointerEvents="none"><Robber /></g>; })()}
      </svg>
      <div className="zoom-ctl">
        <button aria-label="Zoom in" onClick={() => zoomAt(1 / 1.25)}>+</button>
        <button aria-label="Zoom out" onClick={() => zoomAt(1.25)}>−</button>
        <button aria-label="Reset view" onClick={() => { touched.current = false; apply(home); }}>⌂</button>
      </div>
    </div>
  );
}));
