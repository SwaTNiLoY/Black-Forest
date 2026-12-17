import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RESOURCES, hexKey, type ChatMessage, type DevCardType, type GameEnvelope, type GameEvent, type LogEntry, type PlayerColor, type Resource, type ResourceHand } from '@bf/shared';
import { House } from '../board/art';
import { ArmyIcon, Avatar, BankIcon, BuildIcon, BuyDevIcon, CardFace, DevFace, EndTurnIcon, MiniDie, RoadLenIcon, TradeIcon, UnknownCard } from '../ui/icons';
import { COLOR_HEX, DEV_NAME, DEV_TEXT } from '../ui/format';

export const NAME_COLOR: Record<PlayerColor, string> = { red: '#d96a6a', blue: '#2a3f9f', orange: '#d9822b', white: '#8a8a8a', green: '#5fae5a', purple: '#8e4fc7', yellow: '#b09a00', black: '#333' };

type PV = GameEnvelope['view']['players'][number];

/* ------------------------------------------------------------------ log */
const Mini = ({ r }: { r: Resource }) => <CardFace res={r} className="mini" />;
const Cards = ({ h }: { h: Partial<ResourceHand> }) => <>{RESOURCES.flatMap((r) => Array.from({ length: h[r] ?? 0 }, (_, i) => <Mini key={`${r}${i}`} r={r} />))}</>;

function LogLine({ ev, env }: { ev: GameEvent; env: GameEnvelope }) {
  const v = env.view, e = ev as Record<string, any>;
  const pl = (id: string) => v.players.find((p) => p.id === id);
  const Name = ({ id }: { id: string }) => { const p = pl(id); return <b className="lname" style={{ color: p ? NAME_COLOR[p.color] : undefined }}>{p?.name ?? '?'}</b>; };
  const Who = ({ id, children }: { id: string; children: ReactNode }) => { const p = pl(id); return (<p className="logline"><span className="lav"><Avatar color={p ? COLOR_HEX[p.color] : '#999'} bot={env.bots[id]} size={20} /></span><span>{children}</span></p>); };
  const house = (id: string, city = false) => <svg className="lhouse" viewBox="-18 -18 36 34" width="22" height="22"><House color={COLOR_HEX[pl(id)?.color ?? 'red']} city={city} /></svg>;
  const tile = (hex: string) => { const t = v.tiles.find((x) => hexKey(x.q, x.r) === hex); return t ? <><span className="ltok" style={{ color: t.number === 6 || t.number === 8 ? '#c4251c' : '#1e4d2b' }}>{t.number ?? '–'}</span><span className={`lhex t-${t.terrain}`} /></> : null; };
  switch (ev.type) {
    case 'gameStart': return <p className="logline sys">The game begins. Place your first settlement.</p>;
    case 'setupDone': return <p className="logline sys">Setup complete — the game is on!</p>;
    case 'roll': return <Who id={e.player}><Name id={e.player} /> rolled <MiniDie v={e.dice[0]} /> <MiniDie v={e.dice[1]} /></Who>;
    case 'produce': {
      const lines = Object.entries(e.gains as Record<string, ResourceHand>);
      if (!lines.length) return e.sum ? <p className="logline sys">No one collects anything.</p> : null;
      return <>{lines.map(([pid, h]) => <Who key={pid} id={pid}><Name id={pid} /> got <Cards h={h} /></Who>)}{(e.shortage as Resource[]).length > 0 && <p className="logline sys">The bank ran out of {(e.shortage as Resource[]).join(', ')}.</p>}</>;
    }
    case 'buildRoad': return <Who id={e.player}><Name id={e.player} /> built a <svg width="26" height="14" viewBox="0 0 26 14" className="lroad"><rect x="1" y="3" width="24" height="8" rx="3" fill={COLOR_HEX[pl(e.player)?.color ?? 'red']} stroke="#222" strokeWidth="1.5" /></svg></Who>;
    case 'buildSettlement': return <Who id={e.player}><Name id={e.player} /> built a {house(e.player)} (+1 VP)</Who>;
    case 'buildCity': return <Who id={e.player}><Name id={e.player} /> upgraded to a {house(e.player, true)} (+1 VP)</Who>;
    case 'buyDevCard': return <Who id={e.player}><Name id={e.player} /> bought <DevFace className="mini" type={e.card} /></Who>;
    case 'playKnight': return <Who id={e.player}><Name id={e.player} /> played a <DevFace className="mini" type="knight" /> Knight</Who>;
    case 'playRoadBuilding': return <Who id={e.player}><Name id={e.player} /> played <DevFace className="mini" type="roadBuilding" /> Road Building</Who>;
    case 'playYearOfPlenty': return <Who id={e.player}><Name id={e.player} /> played <DevFace className="mini" type="yearOfPlenty" /> and took <Cards h={e.resources} /></Who>;
    case 'playMonopoly': return <Who id={e.player}><Name id={e.player} /> played <DevFace className="mini" type="monopoly" /> and took {e.amount} <Mini r={e.resource} /></Who>;
    case 'robber': return <Who id={e.player}><Name id={e.player} /> moved Robber <span className="lpawn" /> to {tile(e.hex)}</Who>;
    case 'steal': return e.none ? <Who id={e.thief}><Name id={e.thief} /> found nothing to steal from <Name id={e.victim} /></Who>
      : <Who id={e.thief}>{e.thief === v.you ? 'You' : <Name id={e.thief} />} stole {e.resource ? <Mini r={e.resource} /> : <UnknownCard className="mini" />} from {e.victim === v.you ? 'you' : <Name id={e.victim} />}</Who>;
    case 'mustDiscard': return <p className="logline sys">Players with 8+ cards must discard half.</p>;
    case 'discard': return <Who id={e.player}><Name id={e.player} /> discarded {e.resources ? <Cards h={e.resources} /> : `${e.count} cards`}</Who>;
    case 'bankTrade': return <Who id={e.player}><Name id={e.player} /> gave bank <Cards h={e.give} /> and took <Cards h={e.get} /></Who>;
    case 'offerTrade': return <Who id={e.trade.from}><Name id={e.trade.from} /> offers <Cards h={e.trade.give} /> for <Cards h={e.trade.get} /></Who>;
    case 'trade': return <Who id={e.from}><Name id={e.from} /> traded <Cards h={e.give} /> with <Name id={e.with} /> for <Cards h={e.get} /></Who>;
    case 'rejectTrade': return <Who id={e.player}><Name id={e.player} /> declined the trade</Who>;
    case 'tradeClosed': return <p className="logline sys">{e.reason === 'rejected' ? 'Everyone declined the trade.' : 'The trade was withdrawn.'}</p>;
    case 'islandRevealed': return <Who id={e.by}><Name id={e.by} /> uncovered a new hex! ✨{e.bonus && <> and found <Mini r={e.bonus} /></>}</Who>;
    case 'longestRoad': return <p className="logline sys">{e.holder ? <><Name id={e.holder} /> has the Longest Road ({e.length}) (+2 VP)</> : 'Nobody holds the Longest Road any more.'}</p>;
    case 'largestArmy': return <p className="logline sys"><Name id={e.holder} /> has the Largest Army (+2 VP)</p>;
    case 'timeout': return <Who id={e.player}><Name id={e.player} /> ran out of time — a bot played for them</Who>;
    case 'gameOver': return <p className="logline sys">🏆 <Name id={e.winner} /> wins the game!</p>;
    default: return null;
  }
}

export function LogPanel({ log, env }: { log: LogEntry[]; env: GameEnvelope }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [log.length]);
  const shown = useMemo(() => log.filter((l) => l.ev.type !== 'turn' && l.ev.type !== 'tradeClosed' || l.ev.type === 'tradeClosed'), [log]);
  let seenRoll = false;
  return (
    <div className="pn log" ref={ref} role="log" aria-label="Game log">
      {shown.map((l) => {
        const sep = l.ev.type === 'roll' && seenRoll; if (l.ev.type === 'roll') seenRoll = true;
        return <Fragment key={l.seq}>{sep && <hr />}<LogLine ev={l.ev} env={env} /></Fragment>;
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ chat */
export function ChatPanel({ messages, you, onSend, colors }: { messages: ChatMessage[]; you: string; onSend: (t: string) => void; colors: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [unread, setUnread] = useState(0);
  const seen = useRef(messages.length);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) { seen.current = messages.length; setUnread(0); if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; } else setUnread(messages.length - seen.current); }, [messages.length, open]);
  return (
    <div className="pn chat">
      <button className="chat-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>Chat{unread > 0 && <span className="unread">{unread}</span>}</span><span className={`caret ${open ? 'up' : ''}`}>⌃</span>
      </button>
      {open && (
        <>
          <div className="chat-msgs" ref={ref}>{messages.length === 0 && <p className="muted">Say hello 👋</p>}{messages.map((m) => <p key={m.id}><b style={{ color: colors[m.from] ?? '#555' }}>{m.name}{m.from === you ? ' (you)' : ''}:</b> {m.text}</p>)}</div>
          <form className="chat-in" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onSend(text); setText(''); } }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message…" maxLength={200} aria-label="Chat message" /><button className="btn small primary">Send</button>
          </form>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ bank & players */
export function BankPanel({ bank, deck, hidden }: { bank: ResourceHand; deck: number; hidden?: boolean }) {
  return (
    <div className="pn bank" aria-label="Bank">
      <BankIcon />
      {RESOURCES.map((r) => <CardFace key={r} res={r} n={hidden ? '?' : bank[r]} className="stack" />)}
      <DevFace n={hidden ? '?' : deck} className="stack" />
    </div>
  );
}

export function PlayerCard({ p, me, active, bot, connected, bc, hiddenPoints, total }: { p: PV; me: boolean; active: boolean; bot: boolean; connected: boolean; bc: boolean; hiddenPoints: number; total: number }) {
  const col = COLOR_HEX[p.color];
  return (
    <div className={`pc ${me ? 'me' : 'opp'} ${active ? 'active' : ''}`} data-player={p.id}>
      <div className="pc-name">{p.name}{bc && <span className="tag">Bot</span>}{!connected && !bot && <span className="tag warn">Offline</span>}</div>
      <div className="pc-av"><Avatar color={col} bot={bot} size={me ? 52 : 38} /><span className="ribbon">{me && hiddenPoints > 0 ? `${p.points} (${total})` : p.points}</span></div>
      <div className="pc-stat" title="Resource cards"><UnknownCard n={p.resourceCount < 0 ? '?' : p.resourceCount} className="sm" /></div>
      <div className="pc-stat" title="Development cards"><DevFace n={p.devCardCount < 0 ? '?' : p.devCardCount} className="sm" /></div>
      <div className={`pc-stat ico ${p.hasLargestArmy ? 'gold' : ''}`} title="Knights played"><ArmyIcon size={me ? 30 : 26} color={p.hasLargestArmy ? '#e0b028' : me ? '#6d6a62' : '#cfcbc0'} /><b>{p.playedKnights}</b></div>
      <div className={`pc-stat ico ${p.hasLongestRoad ? 'gold' : ''}`} title="Longest road"><RoadLenIcon size={me ? 32 : 28} color={p.hasLongestRoad ? '#e0b028' : me ? '#6d6a62' : '#cfcbc0'} /><b>{p.roadLength}</b></div>
    </div>
  );
}

/* ------------------------------------------------------------------ bottom bar */
export function HandBar({ hand, devCards, turn, canPlay, played, onPlay }: { hand: ResourceHand; devCards: Array<{ type: DevCardType; boughtTurn: number }>; turn: number; canPlay: boolean; played: boolean; onPlay: (t: DevCardType) => void }) {
  const groups = (['knight', 'roadBuilding', 'yearOfPlenty', 'monopoly', 'victoryPoint'] as DevCardType[]).map((t) => {
    const cs = devCards.filter((c) => c.type === t); return { t, n: cs.length, ready: cs.filter((c) => c.boughtTurn < turn).length };
  }).filter((g) => g.n);
  return (
    <div className="hand-bar" data-hand>
      <div className="hand-res">
        {RESOURCES.filter((r) => hand[r] > 0).map((r) => (
          <span key={r} className="rstack" data-res={r}>
            {Array.from({ length: Math.min(hand[r], 3) }, (_, i) => <CardFace key={i} res={r} n={i === Math.min(hand[r], 3) - 1 ? hand[r] : undefined} className="hc" />)}
          </span>
        ))}
        {RESOURCES.every((r) => hand[r] === 0) && <span className="muted empty-hand">No cards yet</span>}
      </div>
      {groups.length > 0 && <><span className="vsep" />
        <div className="hand-dev">{groups.map((g) => {
          const ok = g.t !== 'victoryPoint' && canPlay && !played && g.ready > 0;
          return <button key={g.t} className={`dev-btn ${ok ? 'ok' : ''}`} disabled={!ok} onClick={() => onPlay(g.t)} title={`${DEV_NAME[g.t]} — ${DEV_TEXT[g.t]}${g.t !== 'victoryPoint' && g.ready === 0 ? ' (bought this turn)' : ''}`} data-dev={g.t}><DevFace type={g.t} n={g.n > 1 ? g.n : undefined} className="hc" /></button>;
        })}</div></>}
    </div>
  );
}

export interface ActionBarProps {
  color: string; mode: string | null; enabled: boolean;
  afford: { road: boolean; settlement: boolean; city: boolean; dev: boolean };
  left: { road: number; settlement: number; city: number };
  onMode: (m: 'road' | 'settlement' | 'city') => void; onBuyDev: () => void; onTrade: () => void; onEnd: () => void;
}
export function ActionBar(p: ActionBarProps) {
  const b = (kind: 'road' | 'settlement' | 'city', label: string) => {
    const on = p.enabled && p.afford[kind] && p.left[kind] > 0;
    return (
      <button className={`abtn ${on ? '' : 'off'} ${p.mode === kind ? 'sel' : ''}`} disabled={!on} onClick={() => p.onMode(kind)} data-build={kind} title={label}>
        <BuildIcon kind={kind} color={on ? p.color : '#6fbf92'} /><span className="abadge">{p.left[kind]}</span>
      </button>
    );
  };
  return (
    <div className="action-bar">
      <button className={`abtn ${p.enabled ? '' : 'off'}`} disabled={!p.enabled} onClick={p.onTrade} data-build="trade" title="Trade"><TradeIcon /></button>
      <button className={`abtn ${p.enabled && p.afford.dev ? '' : 'off'}`} disabled={!p.enabled || !p.afford.dev} onClick={p.onBuyDev} data-build="dev" title="Buy development card (sheep + wheat + ore)"><BuyDevIcon /></button>
      {b('road', 'Road (wood + brick)')}{b('settlement', 'Settlement (wood + brick + sheep + wheat)')}{b('city', 'City (2 wheat + 3 ore)')}
      <button className={`abtn ${p.enabled ? 'end' : 'off'}`} disabled={!p.enabled} onClick={p.onEnd} data-action="end" title="End turn"><EndTurnIcon /></button>
    </div>
  );
}

export function Dice({ dice, canRoll, onRoll }: { dice: [number, number] | null; canRoll: boolean; onRoll: () => void }) {
  const [shown, setShown] = useState<[number, number]>(dice ?? [1, 1]);
  const [rolling, setRolling] = useState(false);
  const key = dice ? dice.join('-') : '';
  useEffect(() => {
    if (!dice) return;
    setRolling(true); let n = 0;
    const iv = setInterval(() => { setShown([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]); if (++n > 9) { clearInterval(iv); setShown(dice); setRolling(false); } }, 80);
    return () => clearInterval(iv);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!dice && !canRoll) return null;
  const faces = dice ? shown : ([6, 6] as [number, number]);
  return (
    <button className={`dice-tray ${canRoll ? 'can-roll' : ''}`} disabled={!canRoll} onClick={onRoll} data-action="roll" aria-label={canRoll ? 'Roll dice' : 'Dice'}>
      {faces.map((f, i) => <BigDie key={i} v={f} rolling={rolling} dark={i === 0} />)}
      {canRoll && <span className="roll-label">ROLL</span>}
    </button>
  );
}
const PIPS: Record<number, number[][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
function BigDie({ v, rolling, dark }: { v: number; rolling: boolean; dark: boolean }) {
  return (
    <svg viewBox="-30 -30 60 60" className={`bigdie ${rolling ? 'rolling' : ''}`} role="img" aria-label={`die ${v}`}>
      <rect x="-27" y="-27" width="54" height="54" rx="11" fill={dark ? '#4a494d' : '#cfdce6'} stroke="#1f1f24" strokeWidth="3" />
      <rect x="-23" y="-23" width="46" height="46" rx="8" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="2" />
      {PIPS[v]!.map(([x, y], i) => <circle key={i} cx={x! * 12.5} cy={y! * 12.5} r="5.2" fill="#111" opacity={dark ? 1 : 0.9} />)}
    </svg>
  );
}

function Countdown({ deadline, skew }: { deadline: number; skew: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.ceil((deadline - (now + skew)) / 1000));
  return <div className={`pill timer ${s <= 10 ? 'urgent' : ''}`} aria-label="Turn timer">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</div>;
}
/** The timer ticks inside its own small component, so the rest of the screen is not redrawn every tick. */
export function StatusPill({ text, color, bot, deadline, skew }: { text: string; color: string; bot: boolean; deadline: number | null; skew: number }) {
  return (
    <div className="status-row">
      <div className="pill"><span className="pill-av"><Avatar color={color} bot={bot} size={34} /></span><span className="pill-text">{text}</span></div>
      {deadline !== null && <Countdown deadline={deadline} skew={skew} />}
    </div>
  );
}
