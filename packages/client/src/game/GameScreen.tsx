import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  covers, hexCorners, hexKey, viewLegalCities, viewLegalRoads, viewLegalSettlements, viewOccupancy,
  type DevCardType, type GameEnvelope, type Resource, type TradeOffer,
} from '@bf/shared';
import { Board, type BoardHandle, type Highlights, type Pending, type PickKind } from '../board/Board';
import { getVolume, play, setVolume } from '../audio';
import { store, useStore } from '../store';
import { COLOR_HEX } from '../ui/format';
import { BookIcon, CardFace, CogIcon, ExpandIcon, InfoIcon } from '../ui/icons';
import { ActionBar, BankPanel, ChatPanel, Dice, HandBar, LogPanel, NAME_COLOR, PlayerCard, StatusPill } from './Panels';
import { DiscardModal, Modal, PlentyModal, ResourcePick, VictoryModal } from './Modals';
import { RobberPrompt, StealPanel } from './Robber';
import { TradeOffers, TradePanel } from './Trade';

const COST = { road: { wood: 1, brick: 1 }, settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 }, city: { wheat: 2, ore: 3 }, dev: { sheep: 1, wheat: 1, ore: 1 } } as const;
type Mode = 'road' | 'settlement' | 'city' | 'robber' | 'knight' | null;
interface Flyer { id: number; res: Resource; x: number; y: number; dx: number; dy: number; delay: number }

export function GameScreen({ env, hostId }: { env: GameEnvelope; hostId: string }) {
  const v = env.view;
  const log = useStore((s) => s.log);
  const chat = useStore((s) => s.chat);
  const skew = useStore((s) => s.skew);
  const fast = useStore((s) => s.prefs.fastBuild);
  const code = useStore((s) => s.session?.code);
  const boardRef = useRef<BoardHandle>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [victim, setVictim] = useState<string | null>(null);
  const [modal, setModal] = useState<null | 'plenty' | 'monopoly' | 'settings' | 'rules' | 'info' | 'leave'>(null);
  const [trade, setTrade] = useState<null | { counter?: TradeOffer }>(null);
  const [sheet, setSheet] = useState(false);
  const [volume, setVol] = useState(getVolume());
  const [flyers, setFlyers] = useState<Flyer[]>([]);
  const [pulse, setPulse] = useState<number | null>(null);
  const me = v.players.find((p) => p.id === v.you)!;
  const myTurn = v.current === v.you;
  const colors = useMemo(() => Object.fromEntries(v.players.map((p) => [p.id, COLOR_HEX[p.color]])), [v.players]);
  const names = useMemo(() => Object.fromEntries(v.players.map((p) => [p.id, p.name])) as Record<string, string>, [v.players]);
  const nameColors = useMemo(() => Object.fromEntries(v.players.map((p) => [p.id, NAME_COLOR[p.color]])), [v.players]);

  // ---------------------------------------------------------------- effects for freshly arrived events
  const lastSeq = useRef(log.length ? log[log.length - 1]!.seq : 0);
  useEffect(() => {
    const fresh = log.filter((l) => l.seq > lastSeq.current);
    if (!fresh.length) return;
    lastSeq.current = log[log.length - 1]!.seq;
    const made: Flyer[] = []; let delay = 700;
    for (const l of fresh) {
      const e = l.ev as Record<string, any>;
      if (e.type === 'roll') { setPulse(e.sum); setTimeout(() => setPulse(null), 2600); }
      if (e.type === 'produce' && Array.isArray(e.sources)) {
        for (const s of e.sources as Array<{ vertex: string; player: string; resource: Resource; n: number }>) {
          const from = boardRef.current?.project({ vertex: s.vertex });
          const target = document.querySelector(s.player === v.you ? '[data-hand]' : `[data-player="${s.player}"] .pc-av`) as HTMLElement | null;
          if (!from || !target) continue;
          const r = target.getBoundingClientRect();
          for (let i = 0; i < s.n; i++) made.push({ id: Math.random(), res: s.resource, x: from.x, y: from.y, dx: r.left + r.width / 2 - from.x, dy: r.top + r.height / 2 - from.y, delay: delay += 110 });
        }
      }
    }
    if (made.some((f) => f.dx !== undefined) && fresh.some((l) => (l.ev as Record<string, any>).gains?.[v.you])) play('gain');
    if (made.length) { setFlyers((f) => [...f, ...made]); setTimeout(() => setFlyers((f) => f.filter((x) => !made.includes(x))), delay + 1300); }
  }, [log, v.you]);

  // ---------------------------------------------------------------- what the player can do right now
  const auto: Mode = !myTurn ? null : v.step === 'setupSettlement' ? 'settlement' : v.step === 'setupRoad' || v.step === 'roadBuilding' ? 'road' : v.step === 'robber' ? 'robber' : null;
  const eff: Mode = auto ?? (myTurn && (v.step === 'main' || (v.step === 'roll' && mode === 'knight')) ? mode : null);
  useEffect(() => { setPending(null); setVictim(null); }, [eff, v.version]);
  useEffect(() => { if (!myTurn) setMode(null); }, [myTurn]);
  // the trade window closes by itself when it no longer applies (turn moved on, or the offer being countered is gone)
  useEffect(() => {
    if (!trade) return;
    if (trade.counter ? v.trade?.id !== trade.counter.id : !(myTurn && v.step === 'main')) setTrade(null);
  }, [trade, v.trade, v.step, myTurn]);

  const res = v.yourResources;
  const mainTurn = myTurn && v.step === 'main';
  const left = { road: 15 - me.roads.length, settlement: 5 - me.settlements.length, city: 4 - me.cities.length };
  const can = { road: covers(res, COST.road) && left.road > 0, settlement: covers(res, COST.settlement) && left.settlement > 0, city: covers(res, COST.city) && left.city > 0 && me.settlements.length > 0 };

  /** Fast build: everything you can afford glows on the board — click a spot and it is built straight away. */
  const quick = fast && mainTurn && !eff;
  const hl: Highlights | null = useMemo(() => {
    if (quick) {
      const h: Highlights = {};
      if (can.road) h.edges = viewLegalRoads(v);
      if (can.settlement) h.vertices = viewLegalSettlements(v);
      if (can.city) h.cityVertices = viewLegalCities(v);
      return h.edges?.length || h.vertices?.length || h.cityVertices?.length ? h : null;
    }
    if (!eff) return null;
    if (eff === 'settlement') return { vertices: viewLegalSettlements(v) };
    if (eff === 'city') return { cityVertices: viewLegalCities(v) };
    if (eff === 'road') return { edges: viewLegalRoads(v) };
    return { hexes: v.tiles.map((t) => hexKey(t.q, t.r)).filter((h) => h !== v.robber) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eff, v, quick, can.road, can.settlement, can.city]);

  const busy = useRef(false);
  /** place immediately (fast build) */
  const place = useCallback(async (kind: 'settlement' | 'city' | 'road' | 'robber', id: string, victimId?: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const free = v.step === 'setupSettlement' || v.step === 'setupRoad';
      if (kind === 'settlement') await store.act(free ? { type: 'setupSettlement', vertex: id } : { type: 'buildSettlement', vertex: id });
      else if (kind === 'city') await store.act({ type: 'buildCity', vertex: id });
      else if (kind === 'road') await store.act(free ? { type: 'setupRoad', edge: id } : { type: 'buildRoad', edge: id });
      else await store.act(eff === 'knight' ? { type: 'playKnight', hex: id, victim: victimId } : { type: 'moveRobber', hex: id, victim: victimId });
      setPending(null); setMode(null);
    } finally { busy.current = false; }
  }, [v.step, eff]);
  const victimsAt = useCallback((hex: string) => {
    const occ = viewOccupancy(v), ids = new Set<string>();
    for (const c of hexCorners(hex)) { const o = occ.get(c); if (o && o.pid !== v.you) ids.add(o.pid); }
    return [...ids];
  }, [v]);
  const onPick = useCallback((kind: PickKind, id: string) => {
    const kindOf: 'settlement' | 'city' | 'road' | 'robber' = kind === 'hex' ? 'robber' : kind === 'edge' ? 'road' : (hl?.cityVertices?.includes(id) && !hl?.vertices?.includes(id)) ? 'city' : 'settlement';
    if (fast) { // fast build: no pick-then-confirm
      if (kindOf !== 'robber') return void place(kindOf, id);
      const vs = victimsAt(id);
      if (vs.length <= 1) return void place('robber', id, vs[0]); // nobody (or exactly one) to steal from: just do it
    }
    setPending({ kind: kindOf, id }); setVictim(null);
  }, [fast, hl, place, victimsAt]);

  const robberCandidates = useMemo(() => {
    if (pending?.kind !== 'robber') return [];
    const occ = viewOccupancy(v), ids = new Set<string>();
    for (const c of hexCorners(pending.id)) { const o = occ.get(c); if (o && o.pid !== v.you) ids.add(o.pid); }
    return [...ids];
  }, [pending, v]);

  const victims = useMemo(() => robberCandidates.map((id) => { const p = v.players.find((x) => x.id === id)!; return { id, name: p.name, color: p.color, bot: !!env.bots[id], count: p.resourceCount }; }), [robberCandidates, v.players, env.bots]);

  const confirm = async () => {
    if (!pending) return;
    const free = v.step === 'setupSettlement' || v.step === 'setupRoad';
    let ok = false;
    if (pending.kind === 'settlement') ok = await store.act(free ? { type: 'setupSettlement', vertex: pending.id } : { type: 'buildSettlement', vertex: pending.id });
    else if (pending.kind === 'city') ok = await store.act({ type: 'buildCity', vertex: pending.id });
    else if (pending.kind === 'road') ok = await store.act(free ? { type: 'setupRoad', edge: pending.id } : { type: 'buildRoad', edge: pending.id });
    else {
      const vic = robberCandidates.length > 1 ? victim ?? undefined : robberCandidates[0];
      ok = await store.act(eff === 'knight' ? { type: 'playKnight', hex: pending.id, victim: vic } : { type: 'moveRobber', hex: pending.id, victim: vic });
    }
    if (ok) { setPending(null); setMode(null); }
  };

  const playDev = (t: DevCardType) => {
    if (t === 'knight') setMode('knight');
    else if (t === 'roadBuilding') void store.act({ type: 'playRoadBuilding' });
    else if (t === 'yearOfPlenty') setModal('plenty');
    else if (t === 'monopoly') setModal('monopoly');
  };

  const cur = v.players.find((p) => p.id === v.current)!;
  const pillText = v.step === 'finished' ? 'Game over'
    : v.step === 'setupSettlement' ? (myTurn ? 'Place Settlement' : `${cur.name} is placing a settlement`)
    : v.step === 'setupRoad' ? (myTurn ? 'Place Road' : `${cur.name} is placing a road`)
    : v.step === 'roll' ? (myTurn ? 'Roll the dice' : `${cur.name} is rolling…`)
    : v.step === 'discard' ? (v.discard[v.you] ? 'Discard cards' : 'Waiting for discards…')
    : v.step === 'robber' ? (myTurn ? 'Move the Robber' : `${cur.name} moves the robber`)
    : v.step === 'roadBuilding' ? (myTurn ? `Place ${v.freeRoads} free road${v.freeRoads === 1 ? '' : 's'}` : `${cur.name} is building roads`)
    : myTurn ? 'Your Turn' : `${cur.name}'s Turn`;

  const confirmBar = pending && pending.kind !== 'robber' && (
    <div className="confirm-bar" role="group" aria-label="Confirm placement">
      <span>{`Build ${pending.kind} here?`}</span>
      <button className="btn primary" onClick={confirm}>Confirm</button>
      <button className="btn" onClick={() => setPending(null)}>Cancel</button>
    </div>
  );
  const robberBusy = (v.step === 'robber' || eff === 'knight');
  const robberUi = pending?.kind === 'robber'
    ? <StealPanel victims={victims} selected={victim} onSelect={setVictim} onConfirm={confirm} onCancel={() => setPending(null)} />
    : robberBusy && v.step !== 'finished' && (v.step === 'robber' || (myTurn && eff === 'knight')) ? <RobberPrompt mine={myTurn} who={cur.name} knight={eff === 'knight'} /> : null;

  const order = v.order.map((id) => v.players.find((p) => p.id === id)!);
  const others = order.filter((p) => p.id !== v.you);

  return (
    <div className="cg" data-step={v.step}>
      <div className="cg-board">
        <Board ref={boardRef} view={v} colors={colors} hl={myTurn ? hl : null} pending={pending} pendingColor={colors[v.you]} pulse={pulse} onPick={onPick} />
      </div>

      <div className="cg-tl">
        <button aria-label="Settings" onClick={() => setModal('settings')}><CogIcon /></button>
        <button aria-label="Rules" onClick={() => setModal('rules')}><BookIcon /></button>
        <button aria-label="Fullscreen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.(); }}><ExpandIcon /></button>
        <button aria-label="Game info" onClick={() => setModal('info')}><InfoIcon /></button>
        <button className="sheet-toggle" aria-label="Players and log" onClick={() => setSheet(!sheet)}>☰</button>
      </div>

      <div className={`cg-right ${sheet ? 'open' : ''}`}>
        <LogPanel log={log} env={env} />
        <ChatPanel messages={chat} you={v.you} colors={nameColors} onSend={(t) => store.sendChat(t)} />
        <BankPanel bank={v.bankCounts} deck={v.devDeckCount} hidden={v.config.hideBank} />
        <div className="cg-players">
          {others.map((p) => <PlayerCard key={p.id} p={p} me={false} active={p.id === v.current && v.step !== 'finished'} bot={!!env.bots[p.id]} bc={!!env.botControlled[p.id]} connected={!!env.connected[p.id]} hiddenPoints={0} total={p.points} />)}
          <PlayerCard p={me} me active={myTurn && v.step !== 'finished'} bot={false} bc={false} connected hiddenPoints={v.yourHiddenPoints} total={v.yourPoints} />
        </div>
      </div>

      <div className="cg-status"><StatusPill text={pillText} color={colors[v.current]!} bot={!!env.bots[v.current]} deadline={env.deadline} skew={skew} /></div>
      <div className="cg-dice"><Dice dice={v.dice} canRoll={myTurn && v.step === 'roll'} onRoll={() => store.act({ type: 'roll' })} /></div>

      <div className="cg-bottom">
        {trade ? <TradePanel env={env} counterTo={trade.counter} onClose={() => setTrade(null)} /> : <HandBar hand={res} devCards={v.yourDevCards} turn={v.turnNumber} canPlay={myTurn && (v.step === 'main' || v.step === 'roll')} played={v.devPlayedThisTurn} onPlay={playDev} />}
        <ActionBar color={colors[v.you]!} mode={eff} enabled={mainTurn}
          afford={{ road: covers(res, COST.road), settlement: covers(res, COST.settlement), city: covers(res, COST.city) && me.settlements.length > 0, dev: covers(res, COST.dev) && v.devDeckCount > 0 }}
          left={left} onMode={(m) => setMode(eff === m ? null : m)} onBuyDev={() => store.act({ type: 'buyDevCard' })} onTrade={() => setTrade(trade ? null : {})} onEnd={() => store.act({ type: 'endTurn' })} />
      </div>

      {confirmBar}
      {robberUi}
      <TradeOffers env={env} onCounter={(o) => setTrade({ counter: o })} />
      {v.fog.length > 0 && !pending && <div className="fog-hint">Build next to a cloud to uncover what lies beneath</div>}

      <div className="flyers" aria-hidden>
        {flyers.map((f) => (
          <span key={f.id} className="flyer" style={{ left: f.x - 14, top: f.y - 18, ['--dx' as string]: `${f.dx}px`, ['--dy' as string]: `${f.dy}px`, animationDelay: `${f.delay}ms` }}><CardFace res={f.res} className="mini" /></span>
        ))}
      </div>

      {v.step === 'discard' && v.discard[v.you] ? <DiscardModal env={env} /> : null}
      {modal === 'plenty' && <PlentyModal env={env} onClose={() => setModal(null)} />}
      {modal === 'monopoly' && <ResourcePick title="Monopoly: choose a resource" onClose={() => setModal(null)} onPick={async (r) => { if (await store.act({ type: 'playMonopoly', resource: r })) setModal(null); }} />}
      {modal === 'settings' && (
        <Modal title="Settings" onClose={() => setModal(null)}>
          <label className="vol-row"><span>{volume === 0 ? '🔇' : '🔊'} Volume</span><input type="range" min="0" max="100" value={Math.round(volume * 100)} aria-label="Volume" onChange={(e) => { const x = Number(e.target.value) / 100; setVolume(x); setVol(x); }} onPointerUp={() => play('build')} /></label>
          <label className="check-row" title="Everything you can afford glows on the board — click it and it is built at once, with no confirm button"><input type="checkbox" checked={fast} onChange={(e) => store.setFastBuild(e.target.checked)} /><span><b>Fast build</b> — click a glowing spot to build instantly</span></label>
          <div className="row"><button className="btn" onClick={() => setModal('leave')} data-leave>Leave game…</button></div>
        </Modal>
      )}
      {modal === 'leave' && (
        <Modal title="Leave the game?" onClose={() => setModal(null)}>
          <p>A bot will play your seat while you are away. Your seat stays reserved — you can come back at any time from the home screen with <b>Return to game</b>.</p>
          <div className="row"><button className="btn primary" onClick={() => setModal(null)} data-stay>Stay in the game</button><button className="btn" onClick={() => void store.leave()} data-confirm-leave>Leave</button></div>
        </Modal>
      )}
      {modal === 'info' && (
        <Modal title="Game info" onClose={() => setModal(null)}>
          <p>Room <b className="room-code-inline">{code}</b> · first to <b>{v.config.victoryPoints}</b> victory points wins.</p>
          <p className="muted small">{[v.config.hideBank && 'Bank hidden', v.config.hideHandCounts && 'Hand sizes hidden', v.config.balancedDice && 'Balanced dice', v.config.discoveryBonus && 'Discovery bonus', !v.config.playerTrading && 'No player trading', v.config.discardLimit !== 7 && `Discard above ${v.config.discardLimit}`].filter(Boolean).join(' · ') || 'Standard rules'}</p>
          <p className="muted">Invite link: {`${location.origin}/?room=${code}`}</p>
          <div className="row"><button className="btn" onClick={() => navigator.clipboard?.writeText(`${location.origin}/?room=${code}`)}>Copy invite link</button></div>
        </Modal>
      )}
      {modal === 'rules' && (
        <Modal title="How to play" onClose={() => setModal(null)} wide>
          <ul className="rules">
            <li>Roll two dice. Every hex showing that number pays 1 card to each adjacent settlement and 2 to each city.</li>
            <li>Build roads (wood + brick), settlements (wood + brick + sheep + wheat) and cities (2 wheat + 3 ore). Settlements need one free corner of space between them.</li>
            <li>Trade: open the trade window, click the cards you want in the top row and your own cards to offer. Press the players button to offer to everyone (they can accept, decline or counter-offer, and you pick who to trade with), or the bank button to trade 4:1 — or 2:1 for wood with a settlement on a wood port.</li>
            <li>A 7 makes anyone with 8+ cards discard half, and the roller moves the robber and steals a card.</li>
            <li>Longest Road (5+) and Largest Army (3+ knights) are worth 2 points each. Victory-point cards stay hidden until you win.</li>
            <li><b>The fog:</b> you can’t build a settlement next to a cloud. Build a road along the edge beside it and the cloud lifts, uncovering the hex beneath — land or just sea. Then the corners next to it open up.</li>
          </ul>
        </Modal>
      )}
      {v.step === 'finished' && <VictoryModal env={env} isHost={v.you === hostId} />}
    </div>
  );
}
