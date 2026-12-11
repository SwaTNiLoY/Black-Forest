import { useMemo, useState, type ReactNode } from 'react';
import { RESOURCES, covers, handTotal, viewTradeRatios, type GameEnvelope, type Resource, type ResourceHand } from '@bf/shared';
import { store } from '../store';
import { Cost, Hand, Stepper } from '../ui/Hand';
import { COLOR_HEX, RES_NAME, handText } from '../ui/format';
import { ResourceIcon } from '../ui/icons';

export function Modal({ title, onClose, children, wide }: { title: string; onClose?: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`modal ${wide ? 'wide' : ''}`}>
        <header><h2>{title}</h2>{onClose && <button className="btn ghost small" onClick={onClose} aria-label="Close">✕</button>}</header>
        {children}
      </div>
    </div>
  );
}

const empty = (): ResourceHand => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 });
/** drop zero entries so payloads stay small and readable */
const nz = (h: ResourceHand): Partial<ResourceHand> => Object.fromEntries(RESOURCES.filter((r) => h[r] > 0).map((r) => [r, h[r]]));

export function DiscardModal({ env }: { env: GameEnvelope }) {
  const need = env.view.discard[env.view.you]!;
  const have = env.view.yourResources;
  const [pick, setPick] = useState<ResourceHand>(empty());
  const n = handTotal(pick);
  const add = (r: Resource) => { if (pick[r] < have[r] && n < need) setPick({ ...pick, [r]: pick[r] + 1 }); };
  return (
    <Modal title="The robber strikes!">
      <p>You hold more than 7 cards. Discard <b>{need}</b> ({n}/{need} chosen). Tap a card to add it to the discard pile.</p>
      <Hand hand={have} selectable={pick} onSelect={add} />
      <div className="row"><button className="btn" onClick={() => setPick(empty())}>Reset</button>
        <button className="btn primary" disabled={n !== need} onClick={() => store.act({ type: 'discard', resources: nz(pick) })}>Discard {need}</button></div>
    </Modal>
  );
}

export function ResourcePick({ title, onPick, onClose, bank }: { title: string; onPick: (r: Resource) => void; onClose: () => void; bank?: ResourceHand }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="res-pick">{RESOURCES.map((r) => (
        <button key={r} className={`card res-${r}`} onClick={() => onPick(r)} disabled={bank !== undefined && bank[r] <= 0}><ResourceIcon r={r} size={32} /><span className="label">{RES_NAME[r]}</span></button>))}
      </div>
    </Modal>
  );
}

export function PlentyModal({ env, onClose }: { env: GameEnvelope; onClose: () => void }) {
  const [picked, setPicked] = useState<Resource[]>([]);
  const bank = env.view.bankCounts;
  const left = (r: Resource) => bank[r] - picked.filter((x) => x === r).length;
  return (
    <Modal title="Year of Plenty" onClose={onClose}>
      <p>Choose two resources from the bank ({picked.length}/2).</p>
      <div className="res-pick">{RESOURCES.map((r) => <button key={r} className={`card res-${r}`} disabled={picked.length >= 2 || left(r) <= 0} onClick={() => setPicked([...picked, r])}><ResourceIcon r={r} size={32} /><span className="label">{RES_NAME[r]}</span></button>)}</div>
      <div className="row">{picked.map((r, i) => <span key={i} className="chip"><ResourceIcon r={r} size={16} />{RES_NAME[r]}</span>)}</div>
      <div className="row"><button className="btn" onClick={() => setPicked([])}>Reset</button>
        <button className="btn primary" disabled={picked.length !== 2} onClick={async () => { if (await store.act({ type: 'playYearOfPlenty', resources: [picked[0]!, picked[1]!] })) onClose(); }}>Take resources</button></div>
    </Modal>
  );
}

export function TradeModal({ env, onClose }: { env: GameEnvelope; onClose: () => void }) {
  const v = env.view;
  const [tab, setTab] = useState<'players' | 'bank'>('players');
  const [give, setGive] = useState<ResourceHand>(empty());
  const [get, setGet] = useState<ResourceHand>(empty());
  const others = v.players.filter((p) => p.id !== v.you);
  const [to, setTo] = useState<string[]>([]);
  const ratios = useMemo(() => viewTradeRatios(v), [v]);
  const [bGive, setBGive] = useState<Resource>('wood');
  const [bGet, setBGet] = useState<Resource>('ore');
  const [times, setTimes] = useState(1);
  const overlap = RESOURCES.some((r) => give[r] > 0 && get[r] > 0);
  const valid = handTotal(give) > 0 && handTotal(get) > 0 && !overlap && covers(v.yourResources, give);
  const maxTimes = Math.floor(v.yourResources[bGive] / ratios[bGive]);
  const eligible = RESOURCES.filter((r) => v.yourResources[r] >= ratios[r]);
  const bankOk = bGive !== bGet && times >= 1 && times <= maxTimes && v.bankCounts[bGet] >= times;
  return (
    <Modal title="Trade" onClose={onClose} wide>
      <div className="tabs"><button className={tab === 'players' ? 'on' : ''} onClick={() => setTab('players')}>With players</button><button className={tab === 'bank' ? 'on' : ''} onClick={() => setTab('bank')}>Bank & ports</button></div>
      {tab === 'players' ? (
        <>
          <div className="trade-cols">
            <div><h3>You give</h3>{RESOURCES.map((r) => <Stepper key={r} r={r} value={give[r]} max={v.yourResources[r]} onChange={(n) => setGive({ ...give, [r]: n })} />)}</div>
            <div><h3>You want</h3>{RESOURCES.map((r) => <Stepper key={r} r={r} value={get[r]} onChange={(n) => setGet({ ...get, [r]: n })} />)}</div>
          </div>
          {overlap && <p className="warn-text">You can’t trade a resource for the same resource.</p>}
          <h3>Offer to</h3>
          <div className="row wrap">
            <button className={`chip btn-chip ${to.length === 0 ? 'on' : ''}`} onClick={() => setTo([])}>Everyone</button>
            {others.map((p) => <button key={p.id} className={`chip btn-chip ${to.includes(p.id) ? 'on' : ''}`} onClick={() => setTo(to.includes(p.id) ? to.filter((x) => x !== p.id) : [...to, p.id])}><span className="swatch" style={{ background: COLOR_HEX[p.color] }} />{p.name}</button>)}
          </div>
          <div className="row"><button className="btn primary" disabled={!valid} onClick={async () => { if (await store.act({ type: 'offerTrade', give: nz(give), get: nz(get), ...(to.length ? { to } : {}) })) onClose(); }}>Propose trade</button></div>
        </>
      ) : (
        <>
          <p className="muted">Your best rates: {RESOURCES.map((r) => `${RES_NAME[r]} ${ratios[r]}:1`).join(' · ')}</p>
          <div className="row wrap" aria-label="Eligible trades">{eligible.length ? eligible.map((r) => <button key={r} className={`chip btn-chip ${bGive === r ? 'on' : ''}`} onClick={() => { setBGive(r); setTimes(1); if (bGet === r) setBGet(RESOURCES.find((x) => x !== r)!); }}><ResourceIcon r={r} size={16} />{ratios[r]}:1 {RES_NAME[r]}</button>) : <span className="muted">You don’t have enough of any one resource yet.</span>}</div>
          {eligible.length > 0 && (
            <>
              <div className="bank-row">
                <div><h3>Give</h3><span className="chip"><ResourceIcon r={bGive} size={18} />{ratios[bGive] * times} {RES_NAME[bGive]}</span></div>
                <span className="arrow">→</span>
                <div><h3>Get</h3><div className="row wrap">{RESOURCES.filter((r) => r !== bGive).map((r) => <button key={r} className={`chip btn-chip ${bGet === r ? 'on' : ''}`} onClick={() => setBGet(r)} disabled={v.bankCounts[r] <= 0}><ResourceIcon r={r} size={16} />{times} {RES_NAME[r]}</button>)}</div></div>
              </div>
              <div className="row"><span>How many?</span><button className="btn small" disabled={times <= 1} onClick={() => setTimes(times - 1)}>−</button><output>{times}</output><button className="btn small" disabled={times >= maxTimes} onClick={() => setTimes(times + 1)}>+</button></div>
              <div className="row"><button className="btn primary" disabled={!bankOk} onClick={async () => { if (await store.act({ type: 'bankTrade', give: bGive, get: bGet, times })) onClose(); }}>Trade {ratios[bGive] * times} for {times}</button></div>
            </>
          )}
        </>
      )}
    </Modal>
  );
}

export function TradeBanner({ env }: { env: GameEnvelope }) {
  const v = env.view, t = v.trade;
  if (!t || v.step !== 'main') return null;
  const from = v.players.find((p) => p.id === t.from)!;
  const mine = t.from === v.you;
  const audience = t.to ?? v.players.filter((p) => p.id !== t.from).map((p) => p.id);
  const forMe = audience.includes(v.you);
  const canPay = covers(v.yourResources, t.get);
  const name = (id: string) => v.players.find((p) => p.id === id)?.name ?? '?';
  if (!mine && !forMe) return <div className="trade-banner info">{from.name} is offering a trade to {audience.map(name).join(', ')}</div>;
  return (
    <div className="trade-banner" role="alert">
      <div className="tb-text"><b>{mine ? 'Your offer' : `${from.name} offers`}</b>: <span className="give">{handText(t.give)}</span> ⇄ <span className="get">{handText(t.get)}</span>
        {mine && t.rejectedBy.length > 0 && <span className="muted"> · declined by {t.rejectedBy.map(name).join(', ')}</span>}</div>
      <div className="row">
        {mine ? <button className="btn" onClick={() => store.act({ type: 'cancelTrade' })}>Cancel offer</button> : (
          <>
            <button className="btn primary" disabled={!canPay} title={canPay ? '' : 'You do not have those resources'} onClick={() => store.act({ type: 'acceptTrade', tradeId: t.id })}>Accept</button>
            <button className="btn" onClick={() => store.act({ type: 'rejectTrade', tradeId: t.id })} disabled={t.rejectedBy.includes(v.you)}>Reject</button>
          </>
        )}
      </div>
    </div>
  );
}

export function VictoryModal({ env, isHost }: { env: GameEnvelope; isHost: boolean }) {
  const v = env.view;
  const rows = [...v.players].sort((a, b) => (b.finalPoints ?? 0) - (a.finalPoints ?? 0));
  const winner = v.players.find((p) => p.id === v.winner);
  return (
    <div className="modal-bg victory" role="dialog" aria-label="Game over">
      <div className="confetti" aria-hidden>{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 10) * 0.25}s`, background: Object.values(COLOR_HEX)[i % 8] }} />)}</div>
      <div className="modal wide">
        <h2 className="win-title">🏆 {winner?.name} wins!</h2>
        <p className="muted">{v.winner === v.you ? 'Congratulations — the Black Forest is yours.' : 'A hard-fought game.'}</p>
        <table className="scores"><thead><tr><th>Player</th><th>Points</th><th>Settlements</th><th>Cities</th><th>Knights</th><th>Longest road</th><th>Largest army</th><th>VP cards</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id} className={p.id === v.winner ? 'winner' : ''}>
              <td><span className="swatch" style={{ background: COLOR_HEX[p.color] }} />{p.name}</td><td><b>{p.finalPoints}</b></td>
              <td>{p.settlements.length}</td><td>{p.cities.length}</td><td>{p.playedKnights}</td><td>{p.hasLongestRoad ? '✔ +2' : '–'}</td><td>{p.hasLargestArmy ? '✔ +2' : '–'}</td><td>{p.revealedVictoryCards ?? 0}</td>
            </tr>))}</tbody></table>
        <div className="row">
          {isHost ? <button className="btn primary big" onClick={() => store.rematch()}>Play again</button> : <span className="muted">Waiting for the host to start another game…</span>}
          <button className="btn" onClick={() => store.leave()}>Leave</button>
        </div>
      </div>
    </div>
  );
}
export { Cost };
