// Arus — procedural WebAudio: gamelan-ish plucks for UI, thuds and splashes
// for combat, a low gong for victory. No audio files anywhere.
let ctx = null, muted = false;

export function setMuted(m) { muted = m; }
export const isMuted = () => muted;

function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur, gain = 0.1, freq = 800, delay = 0) {
  if (muted) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + delay;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

// Pelog-ish scale for the plucks.
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659];
export const sfx = {
  select: () => tone(SCALE[4], 0.12, 'triangle', 0.08),
  move: () => { noise(0.09, 0.04, 500); tone(SCALE[2], 0.08, 'triangle', 0.04); },
  swing: () => noise(0.14, 0.09, 2400),
  bow: () => tone(720, 0.16, 'sawtooth', 0.05, 240),
  hit: () => { noise(0.12, 0.16, 420); tone(110, 0.14, 'sine', 0.16, 60); },
  crit: () => { tone(SCALE[7], 0.2, 'square', 0.07); noise(0.18, 0.18, 900); },
  miss: () => noise(0.16, 0.06, 3000),
  splash: () => { noise(0.45, 0.18, 700); tone(300, 0.3, 'sine', 0.06, 90); },
  heal: () => { tone(SCALE[3], 0.25, 'sine', 0.09); tone(SCALE[5], 0.35, 'sine', 0.09, null, 0.12); },
  ability: () => { tone(SCALE[1], 0.2, 'triangle', 0.1); tone(SCALE[4], 0.25, 'triangle', 0.1, null, 0.1); tone(SCALE[6], 0.3, 'triangle', 0.1, null, 0.2); },
  death: () => tone(220, 0.5, 'triangle', 0.12, 55),
  tide: () => { noise(0.9, 0.1, 500); tone(98, 0.8, 'sine', 0.1); },
  turn: () => tone(SCALE[0], 0.14, 'triangle', 0.07),
  win: () => { [0, 2, 4, 7].forEach((n, i) => tone(SCALE[n], 0.6, 'triangle', 0.12, null, i * 0.16)); tone(131, 1.6, 'sine', 0.16, null, 0.7); },
  lose: () => { [4, 2, 1, 0].forEach((n, i) => tone(SCALE[n], 0.55, 'triangle', 0.11, null, i * 0.22)); },
  boon: () => { tone(SCALE[5], 0.3, 'sine', 0.1); tone(SCALE[7], 0.45, 'sine', 0.1, null, 0.14); },
};
