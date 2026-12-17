import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act as rtlAct, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createGame, getView, type GameEnvelope } from '@bf/shared';

vi.mock('../src/audio', async (orig) => ({ ...(await orig<typeof import('../src/audio')>()), play: vi.fn() }));
import { play } from '../src/audio';
import { App } from '../src/App';
import { GameScreen } from '../src/game/GameScreen';
import { Home } from '../src/screens/Home';
import { store } from '../src/store';

const game = () => createGame({ id: 'a', players: [{ id: 'p0', name: 'Ann' }, { id: 'p1', name: 'Bob' }, { id: 'p2', name: 'Cy' }], mapSeed: 4, shufflePlayers: false });
const envOf = (s = game(), you = 'p0'): GameEnvelope => ({ view: getView(s, you), connected: { p0: true, p1: true, p2: true }, botControlled: {}, bots: {}, deadline: null, serverTime: Date.now(), events: [], reset: true });
const push = (events: Array<Record<string, unknown>>) => (store as unknown as { onGame(g: GameEnvelope): void }).onGame({ ...envOf(), reset: false, events: events.map((ev, i) => ({ seq: 100 + i, t: 0, ev: ev as never })) });

beforeEach(() => { vi.mocked(play).mockClear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); store.setFastBuild(true); });

describe('longest road and largest army announcements', () => {
  it('play their own sound and tell everyone in a banner', () => {
    push([{ type: 'longestRoad', holder: 'p1', previous: null, length: 5 }]);
    expect(play).toHaveBeenCalledWith('road');
    expect(store.getState().toasts.some((t) => t.kind === 'info' && /Bob has the Longest Road/.test(t.text))).toBe(true);
    vi.mocked(play).mockClear();
    push([{ type: 'largestArmy', holder: 'p2', previous: null }]);
    expect(play).toHaveBeenCalledWith('army'); expect(play).not.toHaveBeenCalledWith('road');
    expect(store.getState().toasts.some((t) => /Cy has the Largest Army/.test(t.text))).toBe(true);
  });
  it('stay quiet when nobody holds the longest road any more', () => {
    push([{ type: 'longestRoad', holder: null, previous: 'p1', length: 0 }]);
    expect(play).not.toHaveBeenCalledWith('road');
  });
});

describe('leaving, returning and being kicked', () => {
  it('Settings → Leave asks inside the game (not a browser pop-up); Stay keeps playing, Leave calls the store', () => {
    const leave = vi.spyOn(store, 'leave').mockResolvedValue();
    const confirm = vi.spyOn(window, 'confirm');
    const { container } = render(<GameScreen env={envOf()} hostId="p0" />);
    fireEvent.click(screen.getByLabelText('Settings'));
    fireEvent.click(container.ownerDocument.querySelector('[data-leave]')!);
    expect(screen.getByText(/seat stays reserved/)).toBeTruthy();
    fireEvent.click(container.ownerDocument.querySelector('[data-stay]')!);
    expect(leave).not.toHaveBeenCalled(); expect(screen.queryByText('Leave the game?')).toBeNull();
    fireEvent.click(screen.getByLabelText('Settings')); fireEvent.click(container.ownerDocument.querySelector('[data-leave]')!);
    fireEvent.click(container.ownerDocument.querySelector('[data-confirm-leave]')!);
    expect(leave).toHaveBeenCalled(); expect(confirm).not.toHaveBeenCalled();
  });
  it('Home offers "Return to game" for a seat you left, and returning calls the store', () => {
    (store as unknown as { state: object }).state = { ...store.getState(), status: 'online', session: { code: 'ABCDE', playerId: 'x', token: 't', away: true } };
    const back = vi.spyOn(store, 'returnToGame').mockResolvedValue(true);
    const { container } = render(<Home />);
    expect(container.querySelector('[data-resume]')!.textContent).toContain('ABCDE');
    fireEvent.click(screen.getByText('Return to game')); expect(back).toHaveBeenCalled();
  });
  it('a "signed in elsewhere" notice never deletes the seat: you can take it back or go home and return later', async () => {
    (store as unknown as { state: object }).state = { ...store.getState(), status: 'online', kicked: 'You signed in on another device.', session: { code: 'ABCDE', playerId: 'x', token: 't' }, lobby: null, game: null };
    const back = vi.spyOn(store, 'returnToGame').mockResolvedValue(true);
    const a = render(<App />);
    expect(a.container.querySelector('[data-kicked]')).not.toBeNull();
    fireEvent.click(screen.getByText('Take my seat back here')); expect(back).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Not now'));
    await rtlAct(async () => { await Promise.resolve(); });
    expect(store.getState().session).toMatchObject({ code: 'ABCDE', token: 't', away: true }); // kept
    expect(localStorage.getItem('bf.session')).toContain('"away":true');
    expect(a.container.querySelector('[data-resume]')).not.toBeNull();
  });
  it('the settings switch for fast build is remembered', () => {
    render(<GameScreen env={envOf()} hostId="p0" />);
    fireEvent.click(screen.getByLabelText('Settings'));
    const box = screen.getByRole('checkbox', { name: /Fast build/ }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(store.getState().prefs.fastBuild).toBe(false); expect(localStorage.getItem('bf.fastBuild')).toBe('0');
  });
});

describe('player list', () => {
  it('shows all 8 players in slim rows (one per player), yours highlighted', () => {
    const s = createGame({ id: 'e', players: Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, name: `Player${i}` })), mapSeed: 3, shufflePlayers: false });
    const { container } = render(<GameScreen env={{ ...envOf(s), connected: {}, bots: {} }} hostId="p0" />);
    expect(container.querySelectorAll('.cg-players .pc').length).toBe(8);
    expect(container.querySelectorAll('.cg-players .pc.me').length).toBe(1);
    expect(container.querySelectorAll('.pc .pc-name').length).toBe(8);
  });
});
