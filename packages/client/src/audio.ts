/**
 * Soft synthesized sound effects.
 * One shared audio chain (gain → low-pass → compressor), sine/triangle tones only, and a tiny scheduler that plays
 * sounds one after another instead of on top of each other. Same-sound repeats within a short window are dropped,
 * so a burst of events never turns into a smeared "echo".
 */
export type Sfx = 'dice' | 'build' | 'gain' | 'turn' | 'error' | 'robber' | 'reveal' | 'trade' | 'win' | 'click' | 'road' | 'army';
type Note = [freq: number, at: number, dur: number, vol?: number, type?: OscillatorType];
interface Def { notes: Note[]; len: number; gap: number; prio: number }

const SFX: Record<Sfx, Def> = {
  dice: { notes: [[190, 0, 0.07, 0.5, 'triangle'], [160, 0.1, 0.07, 0.45, 'triangle'], [215, 0.2, 0.08, 0.5, 'triangle'], [330, 0.32, 0.14, 0.3]], len: 0.5, gap: 700, prio: 2 },
  build: { notes: [[392, 0, 0.12, 0.4], [523, 0.1, 0.2, 0.4]], len: 0.32, gap: 220, prio: 1 },
  gain: { notes: [[660, 0, 0.09, 0.3], [880, 0.08, 0.14, 0.3]], len: 0.24, gap: 350, prio: 1 },
  turn: { notes: [[523, 0, 0.14, 0.35], [659, 0.14, 0.22, 0.35]], len: 0.38, gap: 900, prio: 2 },
  error: { notes: [[196, 0, 0.2, 0.3]], len: 0.22, gap: 500, prio: 2 },
  robber: { notes: [[131, 0, 0.3, 0.4, 'triangle'], [98, 0.18, 0.36, 0.4, 'triangle']], len: 0.58, gap: 700, prio: 2 },
  reveal: { notes: [[392, 0, 0.3, 0.28], [523, 0.13, 0.3, 0.28], [659, 0.26, 0.42, 0.28]], len: 0.72, gap: 900, prio: 2 },
  trade: { notes: [[440, 0, 0.1, 0.35], [587, 0.09, 0.16, 0.35]], len: 0.26, gap: 450, prio: 1 },
  win: { notes: [[523, 0, 0.22, 0.4], [659, 0.18, 0.22, 0.4], [784, 0.36, 0.22, 0.4], [1047, 0.54, 0.55, 0.4]], len: 1.15, gap: 3000, prio: 3 },
  click: { notes: [[520, 0, 0.05, 0.2]], len: 0.07, gap: 120, prio: 0 },
  // someone just took the Longest Road: a bright, rising major triad
  road: { notes: [[392, 0, 0.16, 0.34], [494, 0.14, 0.16, 0.34], [587, 0.28, 0.16, 0.34], [784, 0.42, 0.46, 0.32]], len: 0.95, gap: 2000, prio: 3 },
  // someone just took the Largest Army: a lower, steadier call with a rising fourth
  army: { notes: [[220, 0, 0.2, 0.4, 'triangle'], [220, 0.22, 0.14, 0.34, 'triangle'], [294, 0.4, 0.22, 0.38, 'triangle'], [440, 0.64, 0.5, 0.38, 'triangle']], len: 1.2, gap: 2000, prio: 3 },
};

const VOL_KEY = 'bf.volume';
let volume = (() => { try { const v = Number(localStorage.getItem(VOL_KEY)); return localStorage.getItem(VOL_KEY) === null || Number.isNaN(v) ? 0.6 : Math.min(1, Math.max(0, v)); } catch { return 0.6; } })();
export const getVolume = () => volume;
export const isMuted = () => volume === 0;
export function setVolume(v: number) {
  volume = Math.min(1, Math.max(0, v));
  try { localStorage.setItem(VOL_KEY, String(volume)); } catch { /* private mode */ }
  if (master && ctx) master.gain.setTargetAtTime(volume * 0.7, ctx.currentTime, 0.02);
}
export const setMuted = (m: boolean) => setVolume(m ? 0 : 0.6);

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let queueEnd = 0;
const last: Partial<Record<Sfx, number>> = {};

function chain(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = typeof window === 'undefined' ? undefined : window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain(); master.gain.value = volume * 0.7;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200; lp.Q.value = 0.5;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
  master.connect(lp); lp.connect(comp); comp.connect(ctx.destination);
  return ctx;
}

function note(c: AudioContext, [freq, at, dur, vol = 0.3, type = 'sine']: Note, start: number) {
  const o = c.createOscillator(), g = c.createGain(), t0 = start + at;
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(dur, 0.04));
  o.connect(g); g.connect(master!);
  o.start(t0); o.stop(t0 + Math.max(dur, 0.04) + 0.03);
}

export function play(s: Sfx) {
  if (volume === 0) return;
  const c = chain(); if (!c) return;
  const def = SFX[s], now = performance.now();
  if (now - (last[s] ?? -1e9) < def.gap) return; // same sound again too soon: drop it
  last[s] = now;
  if (c.state === 'suspended') void c.resume();
  const start = Math.max(c.currentTime + 0.01, queueEnd);
  if (start - c.currentTime > 0.9 && def.prio < 3) return; // don't build a backlog that plays late
  def.notes.forEach((n) => note(c, n, start));
  queueEnd = start + def.len + 0.05;
}

/** test helper */
export function __resetAudio() { ctx = null; master = null; queueEnd = 0; for (const k of Object.keys(last)) delete last[k as Sfx]; }
