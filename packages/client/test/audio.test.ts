import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reuse } from '../src/store';

/** A fake WebAudio so we can assert how sounds are scheduled. */
function fakeAudio() {
  const starts: number[] = []; let t = 0;
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn() });
  class Ctx {
    state = 'running'; destination = {}; get currentTime() { return t; }
    createOscillator() { return { type: '', frequency: param(), connect: (n: unknown) => n, start: (x: number) => starts.push(x), stop: vi.fn() }; }
    createGain() { return { gain: param(), connect: (n: unknown) => n }; }
    createBiquadFilter() { return { type: '', frequency: param(), Q: param(), connect: (n: unknown) => n }; }
    createDynamicsCompressor() { return { threshold: param(), ratio: param(), attack: param(), release: param(), connect: (n: unknown) => n }; }
    resume() { return Promise.resolve(); }
  }
  (window as unknown as { AudioContext: unknown }).AudioContext = Ctx;
  return { starts, advance: (s: number) => { t += s; } };
}

describe('sound', () => {
  beforeEach(() => { vi.resetModules(); localStorage.clear(); });
  it('plays sounds one after another, never on top of each other', async () => {
    const fa = fakeAudio(); const a = await import('../src/audio');
    a.__resetAudio();
    a.play('build'); a.play('gain'); // two different sounds requested at the same moment
    const buildNotes = 2, gainNotes = 2;
    expect(fa.starts).toHaveLength(buildNotes + gainNotes);
    // the second sound starts only after the first has finished (build lasts 0.32 s)
    expect(Math.min(...fa.starts.slice(buildNotes)) - Math.min(...fa.starts.slice(0, buildNotes))).toBeGreaterThanOrEqual(0.32);
  });
  it('drops an identical sound that repeats too quickly (no stuttering echo)', async () => {
    const fa = fakeAudio(); const a = await import('../src/audio');
    a.__resetAudio();
    for (let i = 0; i < 5; i++) a.play('dice');
    expect(fa.starts).toHaveLength(4); // one dice sound (4 notes), the four repeats were dropped
  });
  it('does not build a backlog that plays late, but always plays the victory jingle', async () => {
    const fa = fakeAudio(); const a = await import('../src/audio');
    a.__resetAudio();
    a.play('reveal'); a.play('robber'); a.play('turn'); a.play('trade'); a.play('dice'); // pile up
    const before = fa.starts.length;
    a.play('win');
    expect(fa.starts.length).toBe(before + 4);
    expect(Math.max(...fa.starts.slice(0, before)) - 0).toBeLessThan(2.2);
  });
  it('longest road and largest army have different tunes, are smooth (one at a time) and never repeat in a burst', async () => {
    const fa = fakeAudio(); const a = await import('../src/audio');
    a.__resetAudio();
    a.play('road'); const road = [...fa.starts];
    fa.starts.length = 0; a.__resetAudio(); a.play('army'); const army = [...fa.starts];
    expect(road).toHaveLength(4); expect(army).toHaveLength(4); // two distinct four-note phrases
    fa.starts.length = 0; a.__resetAudio();
    a.play('road'); a.play('road'); a.play('army'); // a repeat of the same sound is dropped; a different one queues after it
    expect(fa.starts).toHaveLength(8);
    expect(Math.min(...fa.starts.slice(4)) - Math.min(...fa.starts.slice(0, 4))).toBeGreaterThanOrEqual(0.95);
  });
  it('volume 0 is silent and the setting is remembered', async () => {
    const fa = fakeAudio(); const a = await import('../src/audio');
    a.__resetAudio(); a.setVolume(0); a.play('build');
    expect(fa.starts).toHaveLength(0); expect(a.isMuted()).toBe(true); expect(localStorage.getItem('bf.volume')).toBe('0');
    a.setVolume(0.4); expect(a.getVolume()).toBe(0.4);
  });
});

describe('structural sharing keeps unchanged data identical', () => {
  it('reuses unchanged subtrees and replaces changed ones', () => {
    const prev = { tiles: [{ q: 1 }, { q: 2 }], players: [{ id: 'a', roads: ['x'] }, { id: 'b', roads: [] as string[] }], step: 'main' };
    const next = JSON.parse(JSON.stringify(prev)); next.players[1].roads.push('y'); next.step = 'roll';
    const out = reuse(prev, next);
    expect(out.tiles).toBe(prev.tiles);
    expect(out.players[0]).toBe(prev.players[0]);
    expect(out.players[1]).not.toBe(prev.players[1]);
    expect(out.players[1]!.roads).toEqual(['y']); expect(out.step).toBe('roll');
    expect(reuse(prev, JSON.parse(JSON.stringify(prev)))).toBe(prev);
  });
});
