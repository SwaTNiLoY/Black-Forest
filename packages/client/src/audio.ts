/** Tiny synthesized sound effects (WebAudio) – no asset files, no licensing. */
let ctx: AudioContext | null = null;
let muted = typeof localStorage !== 'undefined' && localStorage.getItem('bf.muted') === '1';
export const isMuted = () => muted;
export function setMuted(m: boolean) { muted = m; try { localStorage.setItem('bf.muted', m ? '1' : '0'); } catch { /* private mode */ } }

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.12) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, ctx.currentTime + start);
  g.gain.setValueAtTime(0, ctx.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, ctx.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g).connect(ctx.destination);
  o.start(ctx.currentTime + start); o.stop(ctx.currentTime + start + dur + 0.05);
}
function noise(start: number, dur: number, vol = 0.08) {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf; g.gain.value = vol; src.connect(g).connect(ctx.destination); src.start(ctx.currentTime + start);
}
export type Sfx = 'dice' | 'build' | 'gain' | 'turn' | 'error' | 'robber' | 'reveal' | 'trade' | 'win' | 'click';
export function play(s: Sfx) {
  if (muted || typeof window === 'undefined') return;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    switch (s) {
      case 'dice': for (let i = 0; i < 6; i++) noise(i * 0.07, 0.05, 0.1); tone(200, 0.45, 0.1, 'triangle'); break;
      case 'build': tone(330, 0, 0.1, 'square', 0.06); tone(494, 0.08, 0.14, 'square', 0.06); break;
      case 'gain': tone(660, 0, 0.08, 'sine'); tone(880, 0.07, 0.12, 'sine'); break;
      case 'turn': tone(523, 0, 0.12, 'triangle'); tone(784, 0.12, 0.18, 'triangle'); break;
      case 'error': tone(150, 0, 0.18, 'sawtooth', 0.07); break;
      case 'robber': tone(110, 0, 0.3, 'sawtooth', 0.08); tone(82, 0.15, 0.35, 'sawtooth', 0.08); break;
      case 'reveal': [392, 494, 587, 784].forEach((f, i) => tone(f, i * 0.12, 0.35, 'sine', 0.1)); break;
      case 'trade': tone(440, 0, 0.08); tone(554, 0.09, 0.08); tone(659, 0.18, 0.14); break;
      case 'win': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.14, 0.3, 'triangle', 0.12)); break;
      case 'click': tone(600, 0, 0.04, 'sine', 0.05); break;
    }
  } catch { /* audio unavailable */ }
}
