import { useEffect, useMemo, useRef, useState } from 'react';
import {
  covers, hexCorners, hexKey, viewLegalCities, viewLegalRoads, viewLegalSettlements, viewOccupancy,
  type DevCardType, type GameEnvelope, type LogEntry, type Resource,
} from '@bf/shared';
import { Board, type Highlights, type Pending, type PickKind } from '../board/Board';
import { isMuted, setMuted } from '../audio';
import { store, useStore } from '../store';
import { Dice } from '../ui/Dice';
import { Cost, Hand } from '../ui/Hand';
import { COLOR_HEX, DEV_NAME, DEV_TEXT, describe } from '../ui/format';
import { DevIcon } from '../ui/icons';
import { DiscardModal, PlentyModal, ResourcePick, TradeBanner, TradeModal, VictoryModal } from './Modals';

const COST = { road: { wood: 1, brick: 1 }, settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 }, city: { wheat: 2, ore: 3 }, dev: { sheep: 1, wheat: 1, ore: 1 } } as const;
type Mode = 'road' | 'settlement' | 'city' | 'robber' | 'knight' | null;

function useNow(ms = 250) { const [n, setN] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]); return n; }

function Timer({ env }: { env: GameEnvelope }) {
  const now = useNow();
  const skew = useStore((s) => s.skew);
  if (!env.deadline) return null;
  const left = Math.max(0, Math.ceil((env.deadline - (now + skew)) / 1000));
  return <span className={`timer ${left <= 10 ? 'urgent' : ''}`} aria-label="Turn timer">⏱ {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>;
}

function PlayerList({ env }: { env: GameEnvelope }) {
  const v = env.view;
  const order = v.order.map((id) => v.players.find((p) => p.id === id)!);
  return (
    <ul className="players" aria-label="Players">
      {order.map((p) => {
        const active = p.id === v.current && v.step !== 'finished';
        return (
          <li key={p.id} className={`player ${active ? 'active' : ''} ${p.id === v.you ? 'me' : ''}`} data-player={p.id}>
            <div className="avatar" style={{ background: COLOR_HEX[p.color] }} aria-hidden>{p.name[0]!.toUpperCase()}</div>
            <div className="pinfo">
              <div className="pname">
                {p.name}{p.id === v.you ? ' (you)' : ''}
                {env.botControlled[p.id] && <span className="tag">Bot</span>}
                {!env.connected[p.id] && <span className="tag warn" title="Disconnected">Offline</span>}
              </div>
              <div className="pstats" title="resources · dev cards · knights played">
                <span title="Resource cards">🂠 {p.resourceCount}</span><span title="Development cards">📜 {p.devCardCount}</span><span title="Knights played">⚔ {p.playedKnights}</span>
                <span title="Roads left">🛤 {15 - p.roads.length}</span><span title="Settlements / cities">🏠 {p.settlements.length} 🏰 {p.cities.length}</span>
              </div>
              <div className="badges">{p.hasLongestRoad && <span className="badge">Longest Road</span>}{p.hasLargestArmy && <span className="badge">Largest Army</span>}</div>
            </div>
            <div className="vp" title="Victory points (hidden cards not shown)">{p.points}<small>VP</small></div>
          </li>
        );
      })}
    </ul>
  );
}

function Log({ log, names }: { log: LogEntry[]; names: (id: string) => string }) {
  const ref = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => log.map((e) => ({ seq: e.seq, text: describe(e.ev, names), type: e.ev.type })).filter((l) => l.text), [log, names]);
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [lines.length]);
  return <div className="log" ref={ref} aria-label="Game log" role="log">{lines.map((l) => <p key={l.seq} className={`log-${l.type}`}>{l.text}</p>)}</div>;
}

function DevPanel({ env, onKnight, onPlenty, onMonopoly }: { env: GameEnvelope; onKnight: () => void; onPlenty: () => void; onMonopoly: () => void }) {
  const v = env.view;
  const mine = v.current === v.you && (v.step === 'main' || v.step === 'roll');
  const groups = (['knight', 'roadBuilding', 'yearOfPlenty', 'monopoly', 'victoryPoint'] as DevCardType[]).map((t) => {
    const cards = v.yourDevCards.filter((c) => c.type === t);
    return { t, total: cards.length, ready: cards.filter((c) => c.boughtTurn < v.turnNumber).length };
  }).filter((g) => g.total > 0);
  const play = (t: DevCardType) => {
    if (t === 'knight') onKnight();
    else if (t === 'roadBuilding') void store.act({ type: 'playRoadBuilding' });
    else if (t === 'yearOfPlenty') onPlenty();
    else if (t === 'monopoly') onMonopoly();
  };
  return (
    <div className="dev">
      <h3>Development cards <small className="muted">deck: {v.devDeckCount}</small></h3>
      {groups.length === 0 && <p className="muted">No cards yet.</p>}
      {groups.map((g) => (
        <div key={g.t} className="dev-card" data-dev={g.t}>
          <DevIcon type={g.t} />
          <div className="dev-info"><b>{DEV_NAME[g.t]}</b> ×{g.total}{g.ready < g.total && g.t !== 'victoryPoint' ? <span className="muted"> ({g.total - g.ready} new)</span> : null}<div className="muted small">{DEV_TEXT[g.t]}</div></div>
          {g.t !== 'victoryPoint' && <button className="btn small primary" disabled={!mine || v.devPlayedThisTurn || g.ready === 0} onClick={() => play(g.t)} title={v.devPlayedThisTurn ? 'One card per turn' : g.ready === 0 ? 'Cannot play a card the turn you bought it' : ''}>Play</button>}
        </div>
      ))}
    </div>
  );
}

export function GameScreen({ env, hostId }: { env: GameEnvelope; hostId: string }) {
  const v = env.view;
  const log = useStore((s) => s.log);
  const [mode, setMode] = useState<Mode>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [victim, setVictim] = useState<string | null>(null);
  const [modal, setModal] = useState<null | 'trade' | 'plenty' | 'monopoly'>(null);
  const [tab, setTab] = useState<'play' | 'players' | 'log'>('play');
  const [muted, setMut] = useState(isMuted());
  const me = v.players.find((p) => p.id === v.you)!;
  const myTurn = v.current === v.you;
  const colors = useMemo(() => Object.fromEntries(v.players.map((p) => [p.id, COLOR_HEX[p.color]])), [v.players]);
  const names = useMemo(() => { const m = Object.fromEntries(v.players.map((p) => [p.id, p.name])); return (id: string) => m[id] ?? '?'; }, [v.players]);

  const auto: Mode = !myTurn ? null : v.step === 'setupSettlement' ? 'settlement' : v.step === 'setupRoad' || v.step === 'roadBuilding' ? 'road' : v.step === 'robber' ? 'robber' : null;
  const eff: Mode = auto ?? (myTurn && (v.step === 'main' || (v.step === 'roll' && mode === 'knight')) ? mode : null);
  useEffect(() => { setPending(null); setVictim(null); }, [eff, v.version]);
  useEffect(() => { if (!myTurn) setMode(null); }, [myTurn]);

  const hl: Highlights | null = useMemo(() => {
    if (!eff) return null;
    if (eff === 'settlement') return { vertices: viewLegalSettlements(v) };
    if (eff === 'city') return { vertices: viewLegalCities(v) };
    if (eff === 'road') return { edges: viewLegalRoads(v) };
    return { hexes: v.tiles.map((t) => hexKey(t.q, t.r)).filter((h) => h !== v.robber) };
  }, [eff, v]);

  const onPick = (kind: PickKind, id: string) => {
    if (kind === 'vertex') setPending({ kind: eff === 'city' ? 'city' : 'settlement', id });
    else if (kind === 'edge') setPending({ kind: 'road', id });
    else setPending({ kind: 'robber', id });
    setVictim(null);
  };

  const robberCandidates = useMemo(() => {
    if (pending?.kind !== 'robber') return [];
    const occ = viewOccupancy(v), ids = new Set<string>();
    for (const c of hexCorners(pending.id)) { const o = occ.get(c); if (o && o.pid !== v.you) ids.add(o.pid); }
    return [...ids];
  }, [pending, v]);

  const confirm = async () => {
    if (!pending) return;
    const free = v.step === 'setupSettlement' || v.step === 'setupRoad';
    let ok = false;
    if (pending.kind === 'settlement') ok = await store.act(free ? { type: 'setupSettlement', vertex: pending.id } : { type: 'buildSettlement', vertex: pending.id });
    else if (pending.kind === 'city') ok = await store.act({ type: 'buildCity', vertex: pending.id });
    else if (pending.kind === 'road') ok = await store.act(free ? { type: 'setupRoad', edge: pending.id } : { type: 'buildRoad', edge: pending.id });
    else {
      const vic = robberCandidates.length > 1 ? victim ?? undefined : undefined;
      ok = await store.act(eff === 'knight' ? { type: 'playKnight', hex: pending.id, victim: vic } : { type: 'moveRobber', hex: pending.id, victim: vic });
    }
    if (ok) { setPending(null); setMode(null); }
  };

  const res = v.yourResources;
  const afford = (c: Partial<Record<Resource, number>>) => covers(res, c);
  const mainTurn = myTurn && v.step === 'main';
  const buildBtn = (m: Exclude<Mode, null | 'robber' | 'knight'>, label: string, icon: string, enough: boolean) => (
    <button className={`btn build ${eff === m ? 'on' : ''}`} disabled={!mainTurn || !enough} onClick={() => setMode(eff === m ? null : m)} data-build={m}>
      <span className="bicon">{icon}</span><span>{label}</span><Cost cost={COST[m]} />
    </button>
  );
  const pieceLeft = { road: 15 - me.roads.length, settlement: 5 - me.settlements.length, city: 4 - me.cities.length };

  const hint = !myTurn ? `Waiting for ${names(v.current)}…`
    : v.step === 'setupSettlement' ? 'Place a settlement on a glowing spot.'
    : v.step === 'setupRoad' ? 'Now place a road next to your new settlement.'
    : v.step === 'roll' ? 'Roll the dice to begin your turn.'
    : v.step === 'discard' ? 'Waiting for players to discard…'
    : v.step === 'robber' ? 'Move the robber: pick a hex.'
    : v.step === 'roadBuilding' ? `Road Building: place ${v.freeRoads} free road${v.freeRoads === 1 ? '' : 's'}.`
    : eff ? 'Pick a highlighted spot, then confirm.' : 'Trade, build or end your turn.';

  const confirmBar = pending && (
    <div className="confirm-bar" role="group" aria-label="Confirm placement">
      <span>{pending.kind === 'robber' ? (eff === 'knight' ? 'Play Knight here?' : 'Move robber here?') : `Build ${pending.kind} here?`}</span>
      {pending.kind === 'robber' && robberCandidates.length > 1 && (
        <span className="row wrap">Steal from: {robberCandidates.map((id) => <button key={id} className={`chip btn-chip ${victim === id ? 'on' : ''}`} onClick={() => setVictim(id)}><span className="swatch" style={{ background: colors[id] }} />{names(id)}</button>)}</span>
      )}
      <button className="btn primary" onClick={confirm} disabled={pending.kind === 'robber' && robberCandidates.length > 1 && !victim}>Confirm</button>
      <button className="btn" onClick={() => setPending(null)}>Cancel</button>
    </div>
  );

  return (
    <div className="game" data-step={v.step}>
      <header className="topbar">
        <div className="turn-info">
          <span className="swatch big" style={{ background: colors[v.current] }} />
          <div><b>{v.step === 'finished' ? 'Game over' : myTurn ? 'Your turn' : `${names(v.current)}'s turn`}</b><div className="muted small">{hint}</div></div>
          <Timer env={env} />
        </div>
        <div className="top-right">
          <span className="muted small">Goal: {v.config.victoryPoints} VP · Room {useStore((s) => s.session?.code)}</span>
          <button className="btn ghost small" aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => { setMuted(!muted); setMut(!muted); }}>{muted ? '🔇' : '🔊'}</button>
          <button className="btn ghost small" onClick={() => { if (confirm_leave()) void store.leave(); }}>Leave</button>
        </div>
      </header>

      <section className="stage">
        <Board view={v} colors={colors} hl={myTurn ? hl : null} pending={pending} pendingColor={colors[v.you]} onPick={onPick} />
        {confirmBar}
        <TradeBanner env={env} />
        <div className="legend muted small">{v.fog.length > 0 ? `${v.fog.length} unexplored island${v.fog.length > 1 ? 's' : ''} hidden in the fog — build along the glowing sea lanes to find them.` : 'All islands discovered!'}</div>
      </section>

      <nav className="tabs mobile-tabs" aria-label="Panels">
        {(['play', 'players', 'log'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'play' ? 'Play' : t === 'players' ? 'Players' : 'Log'}</button>)}
      </nav>
      <aside className={`side left ${tab === 'players' || tab === 'log' ? '' : 'hide-m'}`}>
        <div className={tab === 'log' ? 'hide-m' : ''}><PlayerList env={env} /></div>
        <div className={`logbox ${tab === 'players' ? 'hide-m' : ''}`}><h3>Game log</h3><Log log={log} names={names} /></div>
      </aside>

      <aside className={`side right ${tab === 'play' ? '' : 'hide-m'}`}>
        <div className="hud">
          <Dice dice={v.dice} />
          {myTurn && v.step === 'roll' && <button className="btn primary big pulse" onClick={() => store.act({ type: 'roll' })} data-action="roll">Roll dice</button>}
          {mainTurn && <button className="btn big" onClick={() => store.act({ type: 'endTurn' })} data-action="end">End turn</button>}
        </div>
        <Hand hand={res} />
        <div className="actions">
          {buildBtn('road', `Road (${pieceLeft.road})`, '🛤️', afford(COST.road) && pieceLeft.road > 0)}
          {buildBtn('settlement', `Settlement (${pieceLeft.settlement})`, '🏠', afford(COST.settlement) && pieceLeft.settlement > 0)}
          {buildBtn('city', `City (${pieceLeft.city})`, '🏰', afford(COST.city) && pieceLeft.city > 0 && me.settlements.length > 0)}
          <button className="btn build" disabled={!mainTurn || !afford(COST.dev) || v.devDeckCount === 0} onClick={() => store.act({ type: 'buyDevCard' })} data-build="dev"><span className="bicon">📜</span><span>Dev card</span><Cost cost={COST.dev} /></button>
          <button className="btn build" disabled={!mainTurn} onClick={() => setModal('trade')} data-build="trade"><span className="bicon">⚖️</span><span>Trade</span></button>
        </div>
        <DevPanel env={env} onKnight={() => setMode('knight')} onPlenty={() => setModal('plenty')} onMonopoly={() => setModal('monopoly')} />
        <div className="muted small bank">Bank: {(['wood', 'brick', 'sheep', 'wheat', 'ore'] as Resource[]).map((r) => `${r} ${v.bankCounts[r]}`).join(' · ')}</div>
      </aside>

      {v.step === 'discard' && v.discard[v.you] ? <DiscardModal env={env} /> : null}
      {v.step === 'discard' && !v.discard[v.you] && <div className="toast-lite">Waiting for {Object.keys(v.discard).map(names).join(', ')} to discard…</div>}
      {modal === 'trade' && <TradeModal env={env} onClose={() => setModal(null)} />}
      {modal === 'plenty' && <PlentyModal env={env} onClose={() => setModal(null)} />}
      {modal === 'monopoly' && <ResourcePick title="Monopoly: choose a resource" onClose={() => setModal(null)} onPick={async (r) => { if (await store.act({ type: 'playMonopoly', resource: r })) setModal(null); }} />}
      {v.step === 'finished' && <VictoryModal env={env} isHost={v.you === hostId} />}
    </div>
  );
}
const confirm_leave = () => window.confirm('Leave the game? A bot will take over your seat.');
