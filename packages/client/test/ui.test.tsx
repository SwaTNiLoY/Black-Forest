import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  applyAction, chooseBotAction, createGame, getView, mulberry32, viewLegalRoads, viewLegalSettlements,
  type GameEnvelope, type GameEvent, type GameState, type LobbyView,
} from '@bf/shared';
import { Board } from '../src/board/Board';
import { GameScreen } from '../src/game/GameScreen';
import { TradeModal, VictoryModal } from '../src/game/Modals';
import { Lobby } from '../src/screens/Lobby';
import { store } from '../src/store';
import { COLOR_HEX, describe as describeEvent } from '../src/ui/format';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player${i}` }));
const game = (n = 3, seed = 4): GameState => createGame({ id: 'ui', players: players(n), mapSeed: seed, shufflePlayers: false });
const envOf = (s: GameState, you = s.current): GameEnvelope => ({
  view: getView(s, you), connected: Object.fromEntries(s.players.map((p) => [p.id, true])), botControlled: {}, deadline: null, serverTime: Date.now(), events: [], reset: true,
});
const colorsOf = (s: GameState) => Object.fromEntries(s.players.map((p) => [p.id, COLOR_HEX[p.color]]));
function toMain(s: GameState) {
  const r = mulberry32(2);
  while (s.step !== 'roll') { const a = chooseBotAction(s, s.current, r)!; const o = applyAction(s, s.current, a); if (!o.ok) throw new Error(o.error); s = o.state; }
  return s;
}

describe('Board', () => {
  it('draws only revealed land, covers hidden islands in fog and never exposes hidden terrain', () => {
    const s = game(4, 5);
    const { container } = render(<Board view={getView(s, 'p0')} colors={colorsOf(s)} />);
    const tiles = container.querySelectorAll('[data-hex]');
    expect(tiles.length).toBe(s.map.tiles.filter((t) => t.island === 'main').length);
    expect(container.querySelectorAll('[data-fog]').length).toBe(2);
    expect(container.querySelectorAll('[data-lane]').length).toBe(4);
    const hiddenKeys = s.map.tiles.filter((t) => t.island.startsWith('i')).map((t) => `${t.q},${t.r}`);
    for (const k of hiddenKeys) expect(container.querySelector(`[data-hex="${k}"]`)).toBeNull();
    expect(container.innerHTML).not.toContain('data-terrain="sea"');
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

  it('lifts the fog and shows the island once its sea lane is built', () => {
    let s = toMain(game(3, 5));
    const isl = s.map.islands.find((i) => i.hidden)!;
    const before = render(<Board view={getView(s, 'p0')} colors={colorsOf(s)} />);
    expect(before.container.querySelector(`[data-fog="${isl.id}"]`)).not.toBeNull();
    before.unmount();
    s = { ...s, revealed: [isl.id] };
    const { container } = render(<Board view={getView(s, 'p0')} colors={colorsOf(s)} />);
    expect(container.querySelector(`[data-fog="${isl.id}"]`)).toBeNull();
    for (const t of s.map.tiles.filter((t) => t.island === isl.id)) expect(container.querySelector(`[data-hex="${t.q},${t.r}"]`)).not.toBeNull();
  });
});

describe('GameScreen', () => {
  it('walks through setup: pick a glowing spot, preview, confirm sends the action', async () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    const s = game(3, 4);
    const { container } = render(<GameScreen env={envOf(s, 'p0')} hostId="p0" />);
    expect(screen.getByText('Your turn')).toBeTruthy();
    const spot = container.querySelectorAll('[data-pick="vertex"]')[5]!;
    fireEvent.click(spot);
    expect(screen.getByText(/Build settlement here/)).toBeTruthy();
    fireEvent.click(screen.getByText('Confirm'));
    expect(act).toHaveBeenCalledWith({ type: 'setupSettlement', vertex: spot.getAttribute('data-id') });
  });

  it('does not let you act on someone else’s turn', () => {
    const s = game(3, 4);
    const { container } = render(<GameScreen env={envOf(s, 'p1')} hostId="p0" />);
    expect(screen.getByText("Player0's turn")).toBeTruthy();
    expect(container.querySelectorAll('[data-pick]').length).toBe(0);
  });

  it('offers the roll button, then build/trade/end-turn controls with costs and disables unaffordable builds', () => {
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    let s = toMain(game(3, 4));
    const { container, rerender } = render(<GameScreen env={envOf(s)} hostId="p0" />);
    fireEvent.click(container.querySelector('[data-action="roll"]')!);
    expect(act).toHaveBeenCalledWith({ type: 'roll' });
    s = { ...s, step: 'main', dice: [3, 4], players: s.players.map((p) => (p.id === s.current ? { ...p, resources: { wood: 1, brick: 1, sheep: 0, wheat: 0, ore: 0 } } : p)) };
    rerender(<GameScreen env={envOf(s)} hostId="p0" />);
    expect((container.querySelector('[data-build="road"]') as HTMLButtonElement).disabled).toBe(false);
    expect((container.querySelector('[data-build="settlement"]') as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector('[data-build="city"]') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(container.querySelector('[data-build="road"]')!);
    const edges = container.querySelectorAll('[data-pick="edge"]');
    expect(edges.length).toBe(viewLegalRoads(getView(s, s.current)).length);
    fireEvent.click(edges[0]!); fireEvent.click(screen.getByText('Confirm'));
    expect(act).toHaveBeenLastCalledWith({ type: 'buildRoad', edge: edges[0]!.getAttribute('data-id') });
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

describe('Trade and victory', () => {
  it('blocks same-resource trades and shows bank rates', () => {
    let s = toMain(game(3, 4)); s = { ...s, step: 'main', players: s.players.map((p) => (p.id === s.current ? { ...p, resources: { wood: 5, brick: 0, sheep: 0, wheat: 0, ore: 0 } } : p)) };
    const act = vi.spyOn(store, 'act').mockResolvedValue(true);
    render(<TradeModal env={envOf(s)} onClose={() => {}} />);
    const propose = screen.getByText('Propose trade') as HTMLButtonElement;
    expect(propose.disabled).toBe(true);
    fireEvent.click(screen.getAllByLabelText('more wood')[0]!); // give 1 wood
    fireEvent.click(screen.getAllByLabelText('more wood')[1]!); // want 1 wood
    expect(screen.getByText(/same resource/)).toBeTruthy(); expect(propose.disabled).toBe(true);
    fireEvent.click(screen.getAllByLabelText('less wood')[1]!);
    fireEvent.click(screen.getAllByLabelText('more ore')[1]!);
    expect(propose.disabled).toBe(false); fireEvent.click(propose);
    expect(act).toHaveBeenCalledWith({ type: 'offerTrade', give: { wood: 1 }, get: { ore: 1 } });
    fireEvent.click(screen.getByText('Bank & ports'));
    expect(screen.getByText(/Wood 4:1/)).toBeTruthy();
    fireEvent.click(screen.getByText(/Trade 4 for 1/));
    expect(act).toHaveBeenLastCalledWith({ type: 'bankTrade', give: 'wood', get: 'ore', times: 1 });
  });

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
    settings: { maxPlayers: 4, victoryPoints: 10, turnTimerSec: null, isPublic: false, mapMode: 'random', shuffleOrder: true },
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
