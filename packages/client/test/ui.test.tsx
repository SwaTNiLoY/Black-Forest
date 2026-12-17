import { afterEach, describe, expect, it, vi } from 'vitest';
import { act as rtlAct, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  applyAction, chooseBotAction, createGame, getView, hexCorners, hexEdgeKey, hexKey, mulberry32, viewLegalRoads, viewLegalSettlements,
  type GameEnvelope, type GameEvent, type GameState, type LobbyView,
} from '@bf/shared';
import { Board } from '../src/board/Board';
import { GameScreen } from '../src/game/GameScreen';
import { ChatPanel, LogPanel } from '../src/game/Panels';
import { VictoryModal } from '../src/game/Modals';
import { Lobby } from '../src/screens/Lobby';
import { store } from '../src/store';
import { COLOR_HEX, describe as describeEvent } from '../src/ui/format';

afterEach(() => { cleanup(); vi.restoreAllMocks(); store.setFastBuild(true); });

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player${i}` }));
const game = (n = 3, seed = 4): GameState => createGame({ id: 'ui', players: players(n), mapSeed: seed, shufflePlayers: false });
const envOf = (s: GameState, you = s.current): GameEnvelope => ({
  view: getView(s, you), connected: Object.fromEntries(s.players.map((p) => [p.id, true])), botControlled: {}, bots: {}, deadline: null, serverTime: Date.now(), events: [], reset: true,
});
const colorsOf = (s: GameState) => Object.fromEntries(s.players.map((p) => [p.id, COLOR_HEX[p.color]]));
function toMain(s: GameState) {
  const r = mulberry32(2);
  while (s.step !== 'roll') { const a = chooseBotAction(s, s.current, r)!; const o = applyAction(s, s.current, a); if (!o.ok) throw new Error(o.error); s = o.state; }
  return s;
}

describe('Board', () => {
  it('draws only revealed land, covers every hidden hex in identical fog and never exposes hidden terrain', () => {
    const s = game(4, 5);
    const { container } = render(<Board view={getView(s, 'p0')} colors={colorsOf(s)} />);
    expect(container.querySelectorAll('[data-hex]').length).toBe(25); // 24 forests + the desert island; everything else is under cloud
    expect(container.querySelectorAll('[data-fog]').length).toBe(30);
    expect([...container.querySelectorAll('[data-hex]')].every((h) => ['forest', 'desert'].includes(h.getAttribute('data-terrain')!))).toBe(true);
    expect(container.querySelectorAll('[data-port]').length).toBe(6);
    const hiddenKeys = s.map.tiles.filter((t) => t.island !== 'main').map((t) => `${t.q},${t.r}`);
    for (const k of hiddenKeys) expect(container.querySelector(`[data-hex="${k}"]`)).toBeNull();
    // clouds over land and sea are drawn identically (same markup shape), so nothing leaks
    const sig = (el: Element) => el.querySelectorAll('path').length;
    expect(new Set([...container.querySelectorAll('[data-fog]')].map(sig)).size).toBe(1);
    expect(container.querySelector('[data-robber="0,0"]')).not.toBeNull();
  });

  it('shows highlights exactly where placement is legal and reports clicks', () => {
    const s = game(3, 4);
    const v = getView(s, 'p0');
    const legal = viewLegalSettlements(v);
    const onPick = vi.fn();
    const { container } = render(<Board view={v} colors={colorsOf(s)} hl={{ vertices: legal }} onPick={onPick} />);
    const spots = container.querySelectorAll('[data-pick="vertex"]');
    expect(spots.length).toBe(legal.length);
    fireEvent.click(spots[3]!);
    expect(onPick).toHaveBeenCalledWith('vertex', spots[3]!.getAttribute('data-id'));
  });

  it('lifts a cloud and shows the hex when it is revealed; the lifted cloud lingers briefly to animate', () => {
    const s = toMain(game(3, 5));
    const target = s.map.tiles.find((t) => t.q === 3 && t.r === -4 && t.island !== 'main')!;
    const a = render(<Board view={getView(s, 'p0')} colors={colorsOf(s)} />);
    expect(a.container.querySelector(`[data-fog="${target.island}"]`)).not.toBeNull();
    a.rerender(<Board view={getView({ ...s, revealed: [target.island] }, 'p0')} colors={colorsOf(s)} />);
    expect(a.container.querySelector(`[data-fog="${target.island}"]`)).toBeNull();
    expect(a.container.querySelectorAll('.fog-out').length).toBe(1); // cloud fading out
    if (target.terrain !== 'sea') expect(a.container.querySelector(`[data-hex="3,-4"]`)).not.toBeNull();
  });

  it('animates: robber glides (position changes via transform), new pieces pop and roads draw, rolled numbers pulse', () => {
    let s = toMain(game(3, 4));
    const a = render(<Board view={getView(s, 'p0')} colors={colorsOf(s)} />);
    const robberAt = () => a.container.querySelector('.robber-pos')!.getAttribute('transform');
    const before = robberAt();
    expect(a.container.querySelector('.pop-in')).toBeNull(); expect(a.container.querySelector('.road-in')).toBeNull();
    expect(a.container.querySelector('.robber-hop')).toBeNull();
    const dest = s.map.tiles.find((t) => t.island === 'main' && `${t.q},${t.r}` !== s.robber)!;
    const edge = hexEdgeKey(hexKey(dest.q, dest.r), 0), vtx = hexCorners(hexKey(dest.q, dest.r))[2]!;
    s = { ...s, robber: hexKey(dest.q, dest.r), players: s.players.map((p, i) => (i === 0 ? { ...p, roads: [...p.roads, edge], cities: [...p.cities, vtx] } : p)) };
    a.rerender(<Board view={getView(s, 'p0')} colors={colorsOf(s)} pulse={dest.number} />);
    expect(robberAt()).not.toBe(before);
    expect(a.container.querySelector('.robber-hop')).not.toBeNull();
    expect(a.container.querySelector('.road-in')).not.toBeNull();
    expect(a.container.querySelector('.pop-in')).not.toBeNull();
    expect(a.container.querySelectorAll('.token-hot').length).toBeGreaterThan(0);
    expect(a.container.querySelectorAll('.hex-rolled').length).toBeGreaterThan(0);
  });
});

describe('GameScreen', () => {
  it('fast build (default): clicking a glowing opening spot places it at once, no confirm button', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const s = game(3, 4);
    const { container } = render(<GameScreen env={envOf(s, 'p0')} hostId="p0" />);
    expect(screen.getByText('Place Settlement')).toBeTruthy();
    const spot = container.querySelectorAll('[data-pick="vertex"]')[5]!;
    fireEvent.click(spot);
    expect(act).toHaveBeenCalledWith({ type: 'setupSettlement', vertex: spot.getAttribute('data-id') });
    expect(screen.queryByText('Confirm')).toBeNull();
  });
  it('with fast build off, you pick a spot, see a preview and confirm', () => {
    store.setFastBuild(false);
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const { container } = render(<GameScreen env={envOf(game(3, 4), 'p0')} hostId="p0" />);
    const spot = container.querySelectorAll('[data-pick="vertex"]')[5]!;
    fireEvent.click(spot);
    expect(act).not.toHaveBeenCalled();
    expect(screen.getByText(/Build settlement here/)).toBeTruthy();
    fireEvent.click(screen.getByText('Confirm'));
    expect(act).toHaveBeenCalledWith({ type: 'setupSettlement', vertex: spot.getAttribute('data-id') });
  });

  it('does not let you act on someone else’s turn', () => {
    const s = game(3, 4);
    const { container } = render(<GameScreen env={envOf(s, 'p1')} hostId="p0" />);
    expect(screen.getByText('Player0 is placing a settlement')).toBeTruthy();
    expect(container.querySelectorAll('[data-pick]').length).toBe(0);
  });

  it('shows only what you can afford on the board and builds it with one click (roads, settlements, city upgrades)', async () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const s = toMain(game(3, 4));
    const { container, rerender } = render(<GameScreen env={envOf(s)} hostId="p0" />);
    fireEvent.click(container.querySelector('[data-action="roll"]')!);
    expect(act).toHaveBeenCalledWith({ type: 'roll' });
    const hand = (h: object) => ({ ...s, step: 'main' as const, dice: [3, 4] as [number, number], players: s.players.map((p) => (p.id === s.current ? { ...p, resources: { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0, ...h } } : p)) });
    rerender(<GameScreen env={envOf(hand({}))} hostId="p0" />); // nothing affordable: nothing glows
    expect(container.querySelectorAll('[data-pick]').length).toBe(0);
    expect((container.querySelector('[data-build="road"]') as HTMLButtonElement).disabled).toBe(true);
    rerender(<GameScreen env={envOf(hand({ wood: 1, brick: 1 }))} hostId="p0" />); // wood + brick: road spots only
    const edges = container.querySelectorAll('[data-pick="edge"]');
    expect(edges.length).toBe(viewLegalRoads(getView(hand({ wood: 1, brick: 1 }), s.current)).length);
    expect(container.querySelectorAll('[data-pick="vertex"]').length).toBe(0);
    fireEvent.click(edges[0]!);
    expect(act).toHaveBeenLastCalledWith({ type: 'buildRoad', edge: edges[0]!.getAttribute('data-id') });
    expect(screen.queryByText('Confirm')).toBeNull();
    await rtlAct(async () => { await Promise.resolve(); }); // let the first build finish (a double click is ignored)
    rerender(<GameScreen env={envOf(hand({ wheat: 2, ore: 3 }))} hostId="p0" />); // a city: your settlements show upgrade spots
    const city = container.querySelectorAll('[data-city]');
    expect(city.length).toBe(s.players.find((p) => p.id === s.current)!.settlements.length);
    fireEvent.click(city[0]!);
    expect(act).toHaveBeenLastCalledWith({ type: 'buildCity', vertex: city[0]!.getAttribute('data-id') });
    rerender(<GameScreen env={envOf(hand({ wood: 1, brick: 1, wheat: 2, ore: 3 }))} hostId="p0" />);
    expect(container.querySelectorAll('[data-pick="edge"]').length).toBeGreaterThan(0); expect(container.querySelectorAll('[data-city]').length).toBeGreaterThan(0); // roads and city upgrades at once
    fireEvent.click(container.querySelector('[data-build="road"]')!); // a build button still narrows the board to that kind
    expect(container.querySelectorAll('[data-city]').length).toBe(0);
    fireEvent.click(container.querySelector('[data-action="end"]')!);
    expect(act).toHaveBeenLastCalledWith({ type: 'endTurn' });
  });

  it('shows the discard dialog only to players who must discard', () => {
    let s = toMain(game(3, 4));
    s = { ...s, step: 'discard', discard: { p1: 4 }, players: s.players.map((p) => (p.id === 'p1' ? { ...p, resources: { wood: 4, brick: 4, sheep: 1, wheat: 0, ore: 0 } } : p)) };
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const a = render(<GameScreen env={envOf(s, 'p1')} hostId="p0" />);
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByText(/more than 7 cards/)).toBeTruthy();
    const btn = within(dlg).getAllByRole('button').find((b) => /Discard 4/.test(b.textContent ?? ''))! as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    for (let i = 0; i < 4; i++) fireEvent.click(within(dlg).getAllByRole('listitem')[0]!);
    expect(btn.disabled).toBe(false); fireEvent.click(btn);
    expect(act).toHaveBeenCalledWith({ type: 'discard', resources: { wood: 4 } });
    a.unmount();
    render(<GameScreen env={envOf(s, 'p2')} hostId="p0" />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders player panels without leaking private information', () => {
    let s = toMain(game(3, 4));
    s = { ...s, players: s.players.map((p) => (p.id === 'p1' ? { ...p, devCards: [{ type: 'victoryPoint' as const, boughtTurn: 0 }] } : p)) };
    const { container } = render(<GameScreen env={envOf(s, 'p0')} hostId="p0" />);
    expect(container.querySelectorAll('[data-player]').length).toBe(3);
    expect(container.textContent).not.toContain('Victory Point');
  });
});

describe('Victory', () => {
  it('shows final scores and a host-only rematch', () => {
    let s = toMain(game(3, 4)); s = { ...s, step: 'finished', winner: 'p1' };
    const rematch = vi.spyOn(store, 'rematch').mockResolvedValue({ ok: true });
    const { unmount } = render(<VictoryModal env={envOf(s, 'p0')} isHost />);
    expect(screen.getByText(/Player1 wins/)).toBeTruthy();
    fireEvent.click(screen.getByText('Play again')); expect(rematch).toHaveBeenCalled();
    unmount();
    render(<VictoryModal env={envOf(s, 'p0')} isHost={false} />);
    expect(screen.queryByText('Play again')).toBeNull();
  });
});

describe('Lobby', () => {
  const lobby = (host: boolean, over: Partial<LobbyView> = {}): LobbyView => ({
    code: 'ABCDE', hostId: 'a', you: host ? 'a' : 'b', inGame: false, canStart: false, startBlockedReason: 'Bob is not ready',
    settings: { maxPlayers: 4, victoryPoints: 10, turnTimerSec: null, isPublic: false, mapMode: 'random', shuffleOrder: true, discardLimit: 7, discoveryBonus: false, balancedDice: false, playerTrading: true, hideBank: false, hideHandCounts: false },
    members: [{ id: 'a', name: 'Ann', color: 'red', ready: true, isBot: false, connected: true, isHost: true }, { id: 'b', name: 'Bob', color: 'blue', ready: false, isBot: false, connected: true, isHost: false }], ...over,
  });
  it('lets only the host edit settings and start; guests can ready up', () => {
    const settings = vi.spyOn(store, 'setSettings').mockResolvedValue({ ok: true });
    const start = vi.spyOn(store, 'start').mockResolvedValue({ ok: true });
    const a = render(<Lobby lobby={lobby(true)} />);
    expect(screen.getByText('ABCDE')).toBeTruthy(); expect(screen.getByText('Bob is not ready')).toBeTruthy();
    expect((screen.getByText('Start game') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByDisplayValue('4'), { target: { value: '8' } });
    expect(settings).toHaveBeenCalledWith({ maxPlayers: 8 });
    a.unmount();
    const ready = vi.spyOn(store, 'ready').mockResolvedValue({ ok: true });
    render(<Lobby lobby={lobby(false)} />);
    expect(screen.queryByText('Start game')).toBeNull();
    fireEvent.click(screen.getByText("I'm ready")); expect(ready).toHaveBeenCalledWith(true);
    void start;
  });
  it('shows how big the bank will be for the current number of players', () => {
    const l = lobby(true);
    const a = render(<Lobby lobby={l} />);
    expect(a.container.querySelector('[data-bank-info]')!.textContent).toBe('Bank for 2 players: 19 of each resource · 25 development cards');
    a.unmount();
    const six = { ...l, members: Array.from({ length: 6 }, (_, i) => ({ ...l.members[0]!, id: `m${i}`, name: `M${i}`, isHost: i === 0 })) };
    expect(render(<Lobby lobby={six} />).container.querySelector('[data-bank-info]')!.textContent).toBe('Bank for 6 players: 24 of each resource · 34 development cards');
  });
  it('the host can switch on house rules; guests see them but cannot change them', () => {
    const settings = vi.spyOn(store, 'setSettings').mockResolvedValue({ ok: true });
    const a = render(<Lobby lobby={lobby(true)} />);
    fireEvent.click(screen.getByLabelText('Hide the bank’s cards')); expect(settings).toHaveBeenLastCalledWith({ hideBank: true });
    fireEvent.click(screen.getByLabelText('Balanced dice')); expect(settings).toHaveBeenLastCalledWith({ balancedDice: true });
    fireEvent.click(screen.getByLabelText('Allow trading between players')); expect(settings).toHaveBeenLastCalledWith({ playerTrading: false });
    fireEvent.change(screen.getByDisplayValue('7 cards'), { target: { value: '9' } }); expect(settings).toHaveBeenLastCalledWith({ discardLimit: 9 });
    a.unmount();
    render(<Lobby lobby={lobby(false)} />);
    expect((screen.getByLabelText('Hide the bank’s cards') as HTMLInputElement).disabled).toBe(true);
  });
});

describe('event log formatting', () => {
  const name = (id: string) => `N${id}`;
  it('describes events and hides private details', () => {
    const e = (x: GameEvent) => describeEvent(x, name);
    expect(e({ type: 'roll', player: 'a', dice: [3, 4], sum: 7 })).toBe('Na rolled 3 + 4 = 7');
    expect(e({ type: 'steal', thief: 'a', victim: 'b' })).toBe('Na stole a card from Nb');
    expect(e({ type: 'steal', thief: 'a', victim: 'b', resource: 'ore' })).toBe('Na stole 1 ore from Nb');
    expect(e({ type: 'islandRevealed', by: 'a', island: 'i1' })).toContain('discovered');
    expect(e({ type: 'buyDevCard', player: 'a' })).toBe('Na bought a development card');
    expect(e({ type: 'produce', sum: 0, gains: {}, shortage: [] })).toBeNull();
  });
});

describe('Colonist-style HUD', () => {
  it('shows bank stacks, opponent cards with counts and the own card with hidden points', () => {
    let s = toMain(game(3, 4));
    s = { ...s, players: s.players.map((p) => (p.id === 'p0' ? { ...p, devCards: [{ type: 'victoryPoint' as const, boughtTurn: 0 }], settlements: ['1,1'] } : p.id === 'p1' ? { ...p, resources: { wood: 2, brick: 0, sheep: 1, wheat: 0, ore: 0 }, playedKnights: 2 } : p)) };
    const { container } = render(<GameScreen env={envOf(s, 'p0')} hostId="p0" />);
    expect(container.querySelectorAll('.pn.bank .cardface').length).toBe(6); // 5 resources + dev deck
    const opp = container.querySelector('[data-player="p1"]')!;
    expect(opp.textContent).toContain('3'); // 3 resource cards, hand contents hidden
    expect(opp.querySelectorAll('[data-card]').length).toBe(0);
    const mine = container.querySelector('[data-player="p0"]')!;
    expect(mine.querySelector('.ribbon')!.textContent).toMatch(/\d+ \(\d+\)/); // public (with hidden VP)
    expect(container.querySelector('[data-dev="victoryPoint"]')).not.toBeNull();
  });
  it('lets only ready dev cards be played, and not twice in a turn', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    let s = toMain(game(3, 4)); s = { ...s, step: 'main', turnNumber: 5, players: s.players.map((p) => (p.id === s.current ? { ...p, devCards: [{ type: 'monopoly' as const, boughtTurn: 2 }, { type: 'knight' as const, boughtTurn: 5 }] } : p)) };
    const { container, rerender } = render(<GameScreen env={envOf(s)} hostId="p0" />);
    expect((container.querySelector('[data-dev="knight"]') as HTMLButtonElement).disabled).toBe(true); // bought this turn
    const mono = container.querySelector('[data-dev="monopoly"]') as HTMLButtonElement;
    expect(mono.disabled).toBe(false); fireEvent.click(mono);
    expect(screen.getByText(/Monopoly: choose a resource/)).toBeTruthy();
    cleanup(); s = { ...s, devPlayedThisTurn: true };
    const b = render(<GameScreen env={envOf(s)} hostId="p0" />);
    expect((b.container.querySelector('[data-dev="monopoly"]') as HTMLButtonElement).disabled).toBe(true);
    void act; void rerender;
  });
  it('renders the log with names, dice and card icons, separating turns', () => {
    const s = game(3, 4);
    const env = envOf(s, 'p0');
    const log = [
      { seq: 1, t: 0, ev: { type: 'roll', player: 'p1', dice: [4, 3], sum: 7 } },
      { seq: 2, t: 0, ev: { type: 'produce', sum: 8, gains: { p2: { wood: 2, brick: 0, sheep: 1, wheat: 0, ore: 0 } }, shortage: [], sources: [] } },
      { seq: 3, t: 0, ev: { type: 'bankTrade', player: 'p1', give: { wood: 4, brick: 0, sheep: 0, wheat: 0, ore: 0 }, get: { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 1 } } },
      { seq: 4, t: 0, ev: { type: 'roll', player: 'p2', dice: [6, 1], sum: 7 } },
      { seq: 5, t: 0, ev: { type: 'steal', thief: 'p0', victim: 'p2', resource: 'sheep' } },
      { seq: 6, t: 0, ev: { type: 'islandRevealed', by: 'p0', island: 'f1', tiles: [], ports: [] } },
    ] as never;
    const { container } = render(<LogPanel log={log} env={env} />);
    expect(container.querySelectorAll('.mini-die').length).toBe(4);
    expect(container.querySelectorAll('hr').length).toBe(1); // between the two rolls
    expect(container.querySelectorAll('[data-card="wood"]').length).toBe(2 + 4); // got 2 + gave 4
    expect(container.textContent).toContain('You stole'); expect(container.textContent).toContain('uncovered a new hex');
  });
  it('hides the bank and opponents’ hand sizes when the host chose those options', () => {
    let s = toMain(game(3, 4)); s = { ...s, config: { ...s.config, hideBank: true, hideHandCounts: true } };
    const { container } = render(<GameScreen env={envOf(s, 'p0')} hostId="p0" />);
    const bankCounts = [...container.querySelectorAll('.pn.bank .cf-count')].map((n) => n.textContent);
    expect(bankCounts).toHaveLength(6); expect(bankCounts.every((x) => x === '?')).toBe(true);
    expect(container.querySelector('[data-player="p1"] .pc-stat .cf-count')!.textContent).toBe('?');
    const mine = container.querySelector('[data-player="p0"] .pc-stat .cf-count')!.textContent;
    expect(mine).not.toBe('?'); // your own hand is always visible
    cleanup();
    const open = render(<GameScreen env={envOf(toMain(game(3, 4)), 'p0')} hostId="p0" />);
    const shown = [...open.container.querySelectorAll('.pn.bank .cf-count')].map((n) => Number(n.textContent));
    expect(shown.slice(0, 5).every((n) => n > 0 && n <= 19)).toBe(true); // a 3-player bank never holds more than 19
    expect(shown[5]).toBe(25); // 3 players: the standard 25 development cards
  });
  it('chat sends trimmed messages through the store', () => {
    const send = vi.spyOn(store, 'sendChat').mockResolvedValue({ ok: true });
    render(<ChatPanel messages={[{ id: 1, from: 'p1', name: 'Bob', text: 'gg', t: 0 }]} you="p0" colors={{ p1: '#00f' }} onSend={(t) => store.sendChat(t)} />);
    fireEvent.click(screen.getByText('Chat'));
    expect(screen.getByText('gg')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Chat message'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByText('Send'));
    expect(send).toHaveBeenCalledWith('hello');
  });
  it('shows the status pill, timer and a roll button only on your roll step', () => {
    const s = toMain(game(3, 4));
    const env = { ...envOf(s), deadline: Date.now() + 61_000 };
    const { container } = render(<GameScreen env={env} hostId="p0" />);
    expect(screen.getByText('Roll the dice')).toBeTruthy();
    expect(container.querySelector('.pill.timer')!.textContent).toMatch(/^1:0\d$/);
    expect((container.querySelector('[data-action="roll"]') as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    const other = render(<GameScreen env={envOf(s, 'p1')} hostId="p0" />);
    expect(other.container.querySelector('[data-action="roll"]')).toBeNull();
  });
});
