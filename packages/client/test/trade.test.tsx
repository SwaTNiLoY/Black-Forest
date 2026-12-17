import { afterEach, describe, expect, it, vi } from 'vitest';
import { act as rtlAct, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { applyAction, chooseBotAction, createGame, edgeEnds, getView, hexCorners, hexKey, mulberry32, type GameEnvelope, type GameState, type TradeOffer } from '@bf/shared';
import { GameScreen } from '../src/game/GameScreen';
import { TradeOffers, TradePanel } from '../src/game/Trade';
import { store } from '../src/store';

afterEach(() => { cleanup(); vi.restoreAllMocks(); store.setFastBuild(true); });
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player${i}` }));
function toMain(n = 3, seed = 4): GameState {
  let s = createGame({ id: 't', players: players(n), mapSeed: seed, shufflePlayers: false });
  const r = mulberry32(2);
  while (s.step !== 'roll') { const o = applyAction(s, s.current, chooseBotAction(s, s.current, r)!); if (!o.ok) throw new Error(o.error); s = o.state; }
  return { ...s, step: 'main' };
}
const withHand = (s: GameState, id: string, h: Partial<Record<string, number>>): GameState => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, resources: { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0, ...h } } : p)) });
const envOf = (s: GameState, you = s.current): GameEnvelope => ({ view: getView(s, you), connected: Object.fromEntries(s.players.map((p) => [p.id, true])), botControlled: {}, bots: {}, deadline: null, serverTime: Date.now(), events: [], reset: true });
const click = (el: Element | null) => fireEvent.click(el!);
const q = (c: HTMLElement, sel: string) => c.querySelector(sel);

describe('trade window', () => {
  it('palette → "I get" row, hand → "I give" row; the hand shrinks as cards move', () => {
    const s = withHand(toMain(), 'p0', { wood: 5, brick: 1 });
    const { container } = render(<TradePanel env={envOf(s)} onClose={() => {}} />);
    const get = q(container, '[data-row="get"]')!, give = q(container, '[data-row="give"]')!, hand = q(container, '[data-row="hand"]')!;
    expect(hand.querySelector('[data-hand="wood"] .cf-count')!.textContent).toBe('5');
    click(q(container, '[data-pal="ore"]')); click(q(container, '[data-pal="ore"]'));
    expect(get.querySelector('[data-card="ore"] .cf-count')!.textContent).toBe('2');
    for (let i = 0; i < 4; i++) click(q(container, '[data-hand="wood"]'));
    expect(give.querySelector('[data-card="wood"] .cf-count')!.textContent).toBe('4');
    expect(hand.querySelector('[data-hand="wood"] .cf-count')!.textContent).toBe('1');
    click(give.querySelector('.tp-card')); // click a given card to take one back
    expect(give.querySelector('[data-card="wood"] .cf-count')!.textContent).toBe('3');
    click(get.querySelector('.tp-card')); // …and an asked-for card to drop one
    expect(get.querySelector('[data-card="ore"] .cf-count')!.textContent).toBe('1');
    // cards you don't have cannot be offered
    click(q(container, '[data-hand="brick"]'));
    expect(give.querySelector('[data-card="brick"] .cf-count')!.textContent).toBe('1');
    expect(q(container, '[data-hand="brick"]')).toBeNull(); // none left in the hand row
  });

  it('bank and players buttons light up (✓) only when the trade is valid, and send the right action', async () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const s = withHand(toMain(), 'p0', { wood: 5 });
    const onClose = vi.fn();
    const { container } = render(<TradePanel env={envOf(s)} onClose={onClose} />);
    const bank = q(container, '[data-trade="bank"]') as HTMLButtonElement, players = q(container, '[data-trade="players"]') as HTMLButtonElement;
    expect(bank.disabled).toBe(true); expect(players.disabled).toBe(true);
    click(q(container, '[data-pal="ore"]'));
    for (let i = 0; i < 3; i++) click(q(container, '[data-hand="wood"]'));
    expect(bank.disabled).toBe(true); expect(players.disabled).toBe(false); // 3 wood is not a 4:1 bank trade, but fine for players
    expect(bank.querySelector('.check-badge')).toBeNull(); expect(players.querySelector('.check-badge')).not.toBeNull();
    click(q(container, '[data-hand="wood"]'));
    expect(bank.disabled).toBe(false); expect(bank.querySelector('.check-badge')).not.toBeNull();
    click(bank);
    expect(act).toHaveBeenCalledWith({ type: 'bankTrade', give: { wood: 4 }, get: { ore: 1 } });
    await rtlAct(async () => { await Promise.resolve(); });
    // the rows reset after the bank trade; now offer to players
    click(q(container, '[data-pal="ore"]')); click(q(container, '[data-pal="any"]')); click(q(container, '[data-hand="wood"]'));
    click(players);
    expect(act).toHaveBeenLastCalledWith({ type: 'offerTrade', give: { wood: 1 }, get: { ore: 1 }, getAny: 1 });
    await rtlAct(async () => { await Promise.resolve(); });
    expect(onClose).toHaveBeenCalled();
  });

  it('refuses the same resource on both sides and offers a close button', () => {
    const s = withHand(toMain(), 'p0', { wood: 3 });
    const onClose = vi.fn();
    const { container } = render(<TradePanel env={envOf(s)} onClose={onClose} />);
    click(q(container, '[data-pal="wood"]')); click(q(container, '[data-hand="wood"]'));
    expect(screen.getByText(/same resource/)).toBeTruthy();
    expect((q(container, '[data-trade="players"]') as HTMLButtonElement).disabled).toBe(true);
    click(q(container, '[data-trade="close"]')); expect(onClose).toHaveBeenCalled();
  });

  it('counter mode starts from the offer with the sides swapped and sends a counter-offer', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    let s = withHand(toMain(), 'p1', { ore: 3 });
    const offer: TradeOffer = { id: 't1', from: 'p0', to: null, give: { wood: 2, brick: 0, sheep: 0, wheat: 0, ore: 0 }, get: { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 1 }, getAny: 0, rejectedBy: [], accepted: [], counters: [] };
    s = { ...s, trade: offer };
    const { container } = render(<TradePanel env={envOf(s, 'p1')} counterTo={offer} onClose={() => {}} />);
    expect(q(container, '[data-row="give"] [data-card="ore"]')).not.toBeNull(); // I give what they asked for
    expect(q(container, '[data-row="get"] [data-card="wood"]')).not.toBeNull();   // I get what they offered
    expect(q(container, '[data-trade="bank"]')).toBeNull();
    click(q(container, '[data-pal="wood"]')); // ask for one more wood
    click(q(container, '[data-trade="players"]'));
    expect(act).toHaveBeenCalledWith({ type: 'counterTrade', tradeId: 't1', give: { ore: 1 }, get: { wood: 3 } });
  });
});

describe('bank trades with several cards', () => {
  const withPort = (s: GameState) => ({ ...s, players: s.players.map((p, i) => (i === 0 ? { ...p, settlements: [...p.settlements, edgeEnds(s.map.ports[0]!.edge)[0]!] } : p)) });
  it('at a 2:1 port, 4 cards buy 2 cards of your choice (any mix), with a live explanation', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const s = withHand(withPort(toMain()), 'p0', { wood: 6, brick: 4 });
    const { container } = render(<TradePanel env={envOf(s)} onClose={() => {}} />);
    const bank = q(container, '[data-trade="bank"]') as HTMLButtonElement, note = () => q(container, '[data-note]')!.textContent;
    expect(note()).toMatch(/Bank rates: .*wood 2:1.*brick 4:1/);
    for (let i = 0; i < 3; i++) click(q(container, '[data-hand="wood"]')); // 3 wood is not a multiple of 2
    expect(bank.disabled).toBe(true); expect(note()).toMatch(/Give 2 wood for each card/);
    click(q(container, '[data-hand="wood"]'));  // 4 wood = 2 cards
    expect(note()).toMatch(/worth 2 cards/); expect(bank.disabled).toBe(true); // …but nothing chosen yet
    click(q(container, '[data-pal="ore"]'));
    expect(bank.disabled).toBe(true); expect(note()).toMatch(/choose 2/); // only 1 of 2 chosen
    click(q(container, '[data-pal="wheat"]'));
    expect(bank.disabled).toBe(false); expect(note()).toMatch(/4 cards → 2 cards of your choice/);
    click(bank);
    expect(act).toHaveBeenCalledWith({ type: 'bankTrade', give: { wood: 4 }, get: { ore: 1, wheat: 1 } });
  });
  it('mixed rates add up: 2 wood (2:1) + 4 brick (4:1) buy 2 cards; 4 brick alone cannot buy 2', () => {
    const s = withHand(withPort(toMain()), 'p0', { wood: 2, brick: 8 });
    const { container } = render(<TradePanel env={envOf(s)} onClose={() => {}} />);
    const bank = q(container, '[data-trade="bank"]') as HTMLButtonElement;
    for (let i = 0; i < 2; i++) click(q(container, '[data-hand="wood"]'));
    for (let i = 0; i < 4; i++) click(q(container, '[data-hand="brick"]'));
    click(q(container, '[data-pal="ore"]')); click(q(container, '[data-pal="ore"]'));
    expect(bank.disabled).toBe(false);
    click(q(container, '[data-pal="sheep"]')); // 3 asked, only 2 earned
    expect(bank.disabled).toBe(true); expect(q(container, '[data-note]')!.textContent).toMatch(/worth 2 cards/);
  });
  it('plain 4:1 still works, and a trade may be turned off for players but not for the bank', () => {
    const base = withHand(toMain(), 'p0', { wood: 8 });
    const off = { ...base, config: { ...base.config, playerTrading: false } };
    const { container } = render(<TradePanel env={envOf(off)} onClose={() => {}} />);
    expect(q(container, '[data-pal="any"]')).toBeNull();
    for (let i = 0; i < 8; i++) click(q(container, '[data-hand="wood"]'));
    click(q(container, '[data-pal="ore"]')); click(q(container, '[data-pal="ore"]'));
    expect((q(container, '[data-trade="bank"]') as HTMLButtonElement).disabled).toBe(false);
    expect((q(container, '[data-trade="players"]') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('incoming and outgoing offers', () => {
  const offer = (over: Partial<TradeOffer> = {}): TradeOffer => ({ id: 't7', from: 'p0', to: null, give: { wood: 2, brick: 0, sheep: 0, wheat: 0, ore: 0 }, get: { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 1 }, getAny: 0, rejectedBy: [], accepted: [], counters: [], ...over });
  it('a responder can accept, decline or counter; accept is disabled without the cards', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const onCounter = vi.fn();
    let s = withHand(toMain(), 'p1', { ore: 1 }); s = { ...s, trade: offer() };
    const a = render(<TradeOffers env={envOf(s, 'p1')} onCounter={onCounter} />);
    click(q(a.container, '[data-offer="accept"]')); expect(act).toHaveBeenCalledWith({ type: 'acceptTrade', tradeId: 't7' });
    click(q(a.container, '[data-offer="decline"]')); expect(act).toHaveBeenLastCalledWith({ type: 'rejectTrade', tradeId: 't7' });
    click(q(a.container, '[data-offer="counter"]')); expect(onCounter).toHaveBeenCalledWith(expect.objectContaining({ id: 't7' }));
    a.unmount();
    const poor = render(<TradeOffers env={envOf(withHand(s, 'p1', {}), 'p1')} onCounter={onCounter} />);
    expect((q(poor.container, '[data-offer="accept"]') as HTMLButtonElement).disabled).toBe(true);
    expect(poor.container.textContent).toContain('don’t have the cards');
  });
  it('the "?" card makes the responder choose which cards to give', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    let s = withHand(toMain(), 'p1', { sheep: 2, wood: 3 }); s = { ...s, trade: offer({ get: { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 }, getAny: 2 }) };
    const { container } = render(<TradeOffers env={envOf(s, 'p1')} onCounter={() => {}} />);
    click(q(container, '[data-offer="accept"]'));
    expect(act).not.toHaveBeenCalled();
    const picker = container.querySelector('.tr-pick')!;
    expect(picker.querySelector('[data-card="wood"]')).toBeNull(); // wood is being offered, so it cannot be given back
    const sheep = picker.querySelector('.tp-card')!;
    click(sheep); click(sheep);
    click(picker.querySelector('.tr-btn.ok'));
    expect(act).toHaveBeenCalledWith({ type: 'acceptTrade', tradeId: 't7', pick: { sheep: 2 } });
  });
  it('the proposer sees every answer and chooses who to trade with', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    let s = toMain(4); s = { ...s, trade: offer({ rejectedBy: ['p3'], accepted: [{ id: 'p1', pick: { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 } }], counters: [{ from: 'p2', give: { wood: 0, brick: 0, sheep: 1, wheat: 0, ore: 0 }, get: { wood: 1, brick: 0, sheep: 0, wheat: 0, ore: 0 } }] }) };
    const { container } = render(<TradeOffers env={envOf(s, 'p0')} onCounter={() => {}} />);
    expect(container.querySelector('[data-resp="p1"]')!.textContent).toContain('accepted');
    expect(container.querySelector('[data-resp="p3"]')!.textContent).toContain('declined');
    click(container.querySelector('[data-resp="p1"] .btn')); expect(act).toHaveBeenCalledWith({ type: 'confirmTrade', tradeId: 't7', with: 'p1' });
    click(container.querySelector('[data-resp="p2"] .btn')); expect(act).toHaveBeenLastCalledWith({ type: 'acceptCounter', tradeId: 't7', from: 'p2' });
    click(screen.getByText('Cancel offer')); expect(act).toHaveBeenLastCalledWith({ type: 'cancelTrade' });
  });
});

describe('robber UI', () => {
  function robberState() {
    let s = toMain(3, 4); s = { ...s, step: 'robber' };
    const hex = hexKey(0, -2), cs = hexCorners(hex);
    s = { ...s, players: s.players.map((p) => (p.id === 'p1' ? { ...p, settlements: [cs[0]!], resources: { wood: 2, brick: 0, sheep: 0, wheat: 0, ore: 0 } } : p.id === 'p2' ? { ...p, settlements: [cs[2]!], resources: { wood: 0, brick: 0, sheep: 1, wheat: 1, ore: 0 } } : p)) };
    return { s, hex };
  }
  it('prompts to move the robber, then lets you choose a victim with card counts before confirming', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const { s, hex } = robberState();
    const { container } = render(<GameScreen env={envOf(s, 'p0')} hostId="p0" />);
    expect(screen.getByText('Choose a hex to move the robber to')).toBeTruthy();
    click(container.querySelector(`[data-pick="hex"][data-id="${hex}"]`));
    expect(screen.getByText('Choose a player to steal 1 random card')).toBeTruthy();
    const ok = container.querySelector('[data-robber-ok]') as HTMLButtonElement;
    expect(ok.disabled).toBe(true); // must pick someone first
    expect(container.querySelector('[data-victim="p1"] .rp-badge')!.textContent).toBe('2');
    expect(container.querySelector('[data-victim="p2"] .rp-badge')!.textContent).toBe('2');
    click(container.querySelector('[data-victim="p2"]')); expect(ok.disabled).toBe(false); click(ok);
    expect(act).toHaveBeenCalledWith({ type: 'moveRobber', hex, victim: 'p2' });
  });
  it('fast build: with one victim (or nobody) the robber moves at once; with fast build off a confirm panel names the victim', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const { s, hex } = robberState();
    const one = { ...s, players: s.players.map((p) => (p.id === 'p2' ? { ...p, settlements: [] } : p)) };
    const a = render(<GameScreen env={envOf(one, 'p0')} hostId="p0" />);
    click(a.container.querySelector(`[data-pick="hex"][data-id="${hex}"]`));
    expect(act).toHaveBeenCalledWith({ type: 'moveRobber', hex, victim: 'p1' });
    a.unmount();
    const none = { ...s, players: s.players.map((p) => ({ ...p, settlements: [] as string[] })) };
    const b = render(<GameScreen env={envOf(none, 'p0')} hostId="p0" />);
    click(b.container.querySelector(`[data-pick="hex"][data-id="${hex}"]`));
    expect(act).toHaveBeenLastCalledWith({ type: 'moveRobber', hex, victim: undefined });
    b.unmount();
    store.setFastBuild(false);
    const c = render(<GameScreen env={envOf(one, 'p0')} hostId="p0" />);
    click(c.container.querySelector(`[data-pick="hex"][data-id="${hex}"]`));
    expect(screen.getByText('Steal 1 random card from Player1')).toBeTruthy();
    click(c.container.querySelector('[data-robber-ok]')); expect(act).toHaveBeenLastCalledWith({ type: 'moveRobber', hex, victim: 'p1' });
  });
  it('other players just see who is moving the robber', () => {
    const { s } = robberState();
    const { container } = render(<GameScreen env={envOf(s, 'p1')} hostId="p0" />);
    expect(screen.getByText('Player0 is moving the robber…')).toBeTruthy();
    expect(container.querySelectorAll('[data-pick]').length).toBe(0);
  });
});
