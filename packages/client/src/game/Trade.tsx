import { useMemo, useState } from 'react';
import { RESOURCES, bankTradeCheck, covers, handTotal, viewTradeRatios, type GameEnvelope, type Resource, type ResourceHand, type TradeOffer } from '@bf/shared';
import { store } from '../store';
import { AnyCard, ArrowIcon, Avatar, BankBuildingIcon, CardFace, CheckBadge, CloseIcon, DevFace, GroupIcon } from '../ui/icons';
import { COLOR_HEX } from '../ui/format';

const zero = (): ResourceHand => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 });
const nz = (h: ResourceHand): Partial<ResourceHand> => Object.fromEntries(RESOURCES.filter((r) => h[r] > 0).map((r) => [r, h[r]]));
const cards = (h: Partial<ResourceHand>, any = 0) => (
  <>{RESOURCES.flatMap((r) => (h[r] ?? 0) > 0 ? [<CardFace key={r} res={r} n={h[r]} className="tc" />] : [])}{any > 0 && <AnyCard n={any} className="tc" />}</>
);

/* ------------------------------------------------------------------ the trade window (palette → "I get" row → "I give" row → my hand) */
export function TradePanel({ env, counterTo, onClose }: { env: GameEnvelope; counterTo?: TradeOffer; onClose: () => void }) {
  const v = env.view;
  const me = v.players.find((p) => p.id === v.you)!;
  // counter mode starts from the offer with the two sides swapped
  const [give, setGive] = useState<ResourceHand>(() => (counterTo ? { ...counterTo.get } : zero()));
  const [get, setGet] = useState<ResourceHand>(() => (counterTo ? { ...counterTo.give } : zero()));
  const [any, setAny] = useState(0);
  const ratios = useMemo(() => viewTradeRatios(v), [v]);
  const hand = v.yourResources;
  const left: ResourceHand = { wood: hand.wood - give.wood, brick: hand.brick - give.brick, sheep: hand.sheep - give.sheep, wheat: hand.wheat - give.wheat, ore: hand.ore - give.ore };
  const giveTypes = RESOURCES.filter((r) => give[r] > 0);
  const overlap = giveTypes.some((r) => get[r] > 0);
  const tradingOn = v.config.playerTrading;
  const playersOk = tradingOn && handTotal(give) > 0 && handTotal(get) + any > 0 && !overlap && (!counterTo || any === 0) && covers(hand, give);
  // bank: every resource you give is worth (count ÷ its rate) cards, e.g. 4 wood at a 2:1 port buys 2 cards of your choice
  const chk = bankTradeCheck(give, get, ratios, v.bankCounts, hand);
  const bankOk = !counterTo && any === 0 && chk.ok;
  const rates = RESOURCES.filter((r) => hand[r] > 0).map((r) => `${r} ${ratios[r]}:1`).join(' · ');
  const note = overlap ? 'You can’t trade a resource for the same resource.'
    : !counterTo && giveTypes.length && any === 0 ? (chk.ok ? `Bank: ${handTotal(give)} cards → ${chk.units} card${chk.units === 1 ? '' : 's'} of your choice` : `Bank: ${chk.reason}`)
    : !counterTo && !giveTypes.length ? `Bank rates: ${rates || '—'}` : '';
  const reset = () => { setGive(zero()); setGet(zero()); setAny(0); };

  const send = async () => {
    const ok = counterTo
      ? await store.act({ type: 'counterTrade', tradeId: counterTo.id, give: nz(give), get: nz(get) })
      : await store.act({ type: 'offerTrade', give: nz(give), get: nz(get), ...(any ? { getAny: any } : {}) });
    if (ok) onClose();
  };
  const bank = async () => { if (await store.act({ type: 'bankTrade', give: nz(give), get: nz(get) })) reset(); };

  return (
    <div className="tp" role="dialog" aria-label={counterTo ? 'Counter offer' : 'Trade'}>
      <div className="tp-main">
        <div className="tp-row tp-palette" aria-label="Cards you can ask for">
          {RESOURCES.map((r) => <button key={r} className="tp-card" data-pal={r} onClick={() => get[r] < 19 && setGet({ ...get, [r]: get[r] + 1 })} title={`Ask for ${r}`}><CardFace res={r} className="tc" /></button>)}
          {!counterTo && tradingOn && <button className="tp-card" data-pal="any" onClick={() => any < 5 && setAny(any + 1)} title="Any card — the other player chooses"><AnyCard className="tc" /></button>}
          <span className="tp-bank-mark" aria-hidden><BankBuildingIcon /></span>
        </div>
        <div className="tp-row tp-get" data-row="get">
          <span className="tp-lead"><GroupIcon /><ArrowIcon dir="down" color="#4cc15a" /></span>
          <span className="tp-cards">
            {RESOURCES.filter((r) => get[r] > 0).map((r) => <button key={r} className="tp-card" onClick={() => setGet({ ...get, [r]: get[r] - 1 })} title="Remove one"><CardFace res={r} n={get[r]} className="tc" /></button>)}
            {any > 0 && <button className="tp-card" onClick={() => setAny(any - 1)} title="Remove one"><AnyCard n={any} className="tc" /></button>}
            {handTotal(get) + any === 0 && <span className="tp-hint">Click a card above to ask for it</span>}
          </span>
        </div>
        <div className="tp-row tp-give" data-row="give">
          <span className="tp-lead"><Avatar color={COLOR_HEX[me.color]} size={34} /><ArrowIcon dir="up" color="#e8584a" /></span>
          <span className="tp-cards">
            {RESOURCES.filter((r) => give[r] > 0).map((r) => <button key={r} className="tp-card" onClick={() => setGive({ ...give, [r]: give[r] - 1 })} title="Take back"><CardFace res={r} n={give[r]} className="tc" /></button>)}
            {handTotal(give) === 0 && <span className="tp-hint">Click your cards below to offer them</span>}
          </span>
        </div>
        <div className="tp-row tp-hand" data-row="hand">
          {RESOURCES.filter((r) => left[r] > 0).map((r) => <button key={r} className="tp-card" data-hand={r} onClick={() => setGive({ ...give, [r]: give[r] + 1 })} title={`Offer ${r}`}><CardFace res={r} n={left[r]} className="tc" /></button>)}
          {v.yourDevCards.length > 0 && <><span className="vsep" /><DevFace n={v.yourDevCards.length} className="tc dim" /></>}
          {RESOURCES.every((r) => hand[r] === 0) && <span className="tp-hint">You have no cards</span>}
        </div>
        {note && <div className={`tp-note ${overlap || (giveTypes.length > 0 && !chk.ok && !playersOk) ? 'bad' : ''}`} data-note>{note}</div>}
      </div>
      <div className="tp-side">
        {!counterTo && <button className={`abtn tp-btn ${bankOk ? '' : 'off'}`} disabled={!bankOk} onClick={bank} data-trade="bank" title={bankOk ? 'Trade with the bank' : chk.reason ?? 'Trade with the bank'}><BankBuildingIcon />{bankOk && <CheckBadge />}</button>}
        <button className={`abtn tp-btn ${playersOk ? '' : 'off'}`} disabled={!playersOk} onClick={send} data-trade="players" title={!tradingOn ? 'Trading between players is turned off in this game' : counterTo ? 'Send counter-offer' : 'Offer to the other players'}><GroupIcon size={46} />{playersOk && <CheckBadge />}</button>
        <button className="abtn tp-btn close" onClick={onClose} data-trade="close" title="Close"><CloseIcon /></button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ an offer made to me */
export function TradeOffers({ env, onCounter }: { env: GameEnvelope; onCounter: (t: TradeOffer) => void }) {
  const v = env.view, t = v.trade;
  const [picking, setPicking] = useState<ResourceHand | null>(null);
  if (!t || v.step !== 'main') return null;
  if (t.from === v.you) return <TradeStatus env={env} t={t} />;
  const from = v.players.find((p) => p.id === t.from)!;
  const audience = t.to ?? v.players.filter((p) => p.id !== t.from).map((p) => p.id);
  if (!audience.includes(v.you)) return <div className="tr-card info"><b>{from.name}</b> is offering a trade…</div>;
  const hand = v.yourResources;
  const mine = t.accepted.find((a) => a.id === v.you);
  const counter = t.counters.find((c) => c.from === v.you);
  const declined = t.rejectedBy.includes(v.you);
  const need = RESOURCES.reduce((o, r) => ({ ...o, [r]: t.get[r] }), zero());
  const canPay = covers(hand, need) && (t.getAny === 0 || RESOURCES.some((r) => t.give[r] === 0 && hand[r] - need[r] > 0));
  const accept = async (pick?: ResourceHand) => { if (await store.act({ type: 'acceptTrade', tradeId: t.id, ...(pick ? { pick: nz(pick) } : {}) })) setPicking(null); };
  const pickTotal = picking ? handTotal(picking) : 0;
  return (
    <div className="tr-card" role="alert" aria-label="Trade offer">
      <div className="tr-head"><Avatar color={COLOR_HEX[from.color]} bot={!!env.bots[from.id]} size={36} /><b>{from.name}</b> wants to trade</div>
      <div className="tr-body">
        <div className="tr-side"><span className="tr-label">You get</span><span className="tr-cards">{cards(t.give)}</span></div>
        <span className="tr-swap" aria-hidden>⇄</span>
        <div className="tr-side"><span className="tr-label">You give</span><span className="tr-cards">{cards(t.get, t.getAny)}</span></div>
      </div>
      {picking ? (
        <div className="tr-pick">
          <span className="tr-label">Choose {t.getAny} card{t.getAny === 1 ? '' : 's'} to give ({pickTotal}/{t.getAny})</span>
          <span className="tr-cards">{RESOURCES.filter((r) => t.give[r] === 0 && hand[r] - need[r] > 0).map((r) => <button key={r} className="tp-card" onClick={() => pickTotal < t.getAny && picking[r] < hand[r] - need[r] && setPicking({ ...picking, [r]: picking[r] + 1 })}><CardFace res={r} n={hand[r] - need[r] - picking[r]} className="tc" /></button>)}</span>
          <span className="tr-btns"><button className="tr-btn ok" disabled={pickTotal !== t.getAny} onClick={() => accept(picking)} aria-label="Confirm">✓</button><button className="tr-btn no" onClick={() => setPicking(null)} aria-label="Back">✕</button></span>
        </div>
      ) : (
        <div className="tr-actions">
          {mine ? <span className="tr-wait">You accepted — waiting for {from.name}…</span> : counter ? <span className="tr-wait">Counter-offer sent — waiting for {from.name}…</span> : declined ? <span className="tr-wait">You declined</span> : !canPay ? <span className="tr-wait">You don’t have the cards for this</span> : null}
          <button className="tr-btn ok" disabled={!canPay || !!mine} onClick={() => (t.getAny > 0 ? setPicking(zero()) : accept())} data-offer="accept" aria-label="Accept">✓</button>
          <button className="tr-btn mid" onClick={() => onCounter(t)} data-offer="counter" aria-label="Counter-offer" title="Make a counter-offer">⇄</button>
          <button className="tr-btn no" disabled={declined} onClick={() => store.act({ type: 'rejectTrade', tradeId: t.id })} data-offer="decline" aria-label="Decline">✕</button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ my own offer: who answered what */
function TradeStatus({ env, t }: { env: GameEnvelope; t: TradeOffer }) {
  const v = env.view;
  const audience = t.to ?? v.players.filter((p) => p.id !== t.from).map((p) => p.id);
  return (
    <div className="tr-card" role="status" aria-label="Your trade offer">
      <div className="tr-head"><b>Your offer</b><span className="tr-cards sm">{cards(t.give)}</span><span aria-hidden>⇄</span><span className="tr-cards sm">{cards(t.get, t.getAny)}</span></div>
      <ul className="tr-list">
        {audience.map((id) => {
          const p = v.players.find((x) => x.id === id)!;
          const acc = t.accepted.find((a) => a.id === id), ctr = t.counters.find((c) => c.from === id), no = t.rejectedBy.includes(id);
          return (
            <li key={id} data-resp={id} className={acc ? 'yes' : no ? 'no' : ctr ? 'ctr' : ''}>
              <Avatar color={COLOR_HEX[p.color]} bot={!!env.bots[id]} size={30} /><span className="tr-name">{p.name}</span>
              {acc && <><span className="tr-state ok">accepted</span><button className="btn small primary" onClick={() => store.act({ type: 'confirmTrade', tradeId: t.id, with: id })}>Trade</button></>}
              {ctr && <><span className="tr-cards sm">{cards(ctr.get)}</span><span aria-hidden>⇄</span><span className="tr-cards sm">{cards(ctr.give)}</span><button className="btn small primary" onClick={() => store.act({ type: 'acceptCounter', tradeId: t.id, from: id })}>Accept</button></>}
              {no && <span className="tr-state no">declined</span>}
              {!acc && !ctr && !no && <span className="tr-state wait">thinking<i>.</i><i>.</i><i>.</i></span>}
            </li>
          );
        })}
      </ul>
      <div className="tr-actions"><button className="btn small" onClick={() => store.act({ type: 'cancelTrade' })}>Cancel offer</button></div>
    </div>
  );
}
