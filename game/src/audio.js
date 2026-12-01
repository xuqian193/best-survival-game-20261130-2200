// Synthesised WebAudio sounds only — no audio files. Everything is
// built from oscillators and filtered noise at run time.
export function createAudio() {
  return {
    ctx: null,
    muted: false,
    padNodes: null,
    crackleTimer: 0,
  };
}

export function ensureAudio(audio) {
  if (audio.ctx) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return true;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    audio.ctx = new AC();
    startPad(audio);
    return true;
  } catch (e) {
    return false;
  }
}

function startPad(audio) {
  const ctx = audio.ctx;
  const gain = ctx.createGain();
  gain.gain.value = 0.035;
  gain.connect(ctx.destination);
  const o1 = ctx.createOscillator();
  o1.type = 'sine';
  o1.frequency.value = 110;
  const o2 = ctx.createOscillator();
  o2.type = 'triangle';
  o2.frequency.value = 164.81;
  const o3 = ctx.createOscillator();
  o3.type = 'sine';
  o3.frequency.value = 220;
  const g2 = ctx.createGain();
  g2.gain.value = 0.4;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.015;
  lfo.connect(lfoGain);
  lfoGain.connect(gain.gain);
  o1.connect(gain);
  o2.connect(g2);
  g2.connect(gain);
  o3.connect(gain);
  o1.start();
  o2.start();
  o3.start();
  lfo.start();
  audio.padNodes = { gain, oscillators: [o1, o2, o3, lfo] };
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.padNodes) audio.padNodes.gain.gain.value = muted ? 0 : 0.035;
}

function noiseBuffer(ctx, seconds) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function blip(audio, freqA, freqB, dur, type, vol) {
  if (!audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freqA, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, freqB), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol || 0.15, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noiseHit(audio, dur, filterFreq, vol) {
  if (!audio.ctx || audio.muted) return;
  const ctx = audio.ctx;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, dur + 0.05);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = filterFreq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol || 0.2, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(ctx.destination);
  src.start(t);
  src.stop(t + dur + 0.05);
}

export function playSound(audio, name) {
  if (!audio.ctx || audio.muted) return;
  switch (name) {
    case 'chop':
      noiseHit(audio, 0.09, 900, 0.25);
      blip(audio, 180, 70, 0.1, 'triangle', 0.18);
      break;
    case 'pickup':
      blip(audio, 660, 990, 0.12, 'sine', 0.14);
      break;
    case 'eat':
      blip(audio, 320, 180, 0.09, 'square', 0.1);
      setTimeout(() => blip(audio, 280, 160, 0.09, 'square', 0.09), 110);
      break;
    case 'swing':
      noiseHit(audio, 0.14, 2400, 0.1);
      break;
    case 'hit':
      noiseHit(audio, 0.12, 700, 0.3);
      blip(audio, 140, 60, 0.14, 'sawtooth', 0.16);
      break;
    case 'bite':
      blip(audio, 90, 45, 0.25, 'sawtooth', 0.25);
      noiseHit(audio, 0.18, 500, 0.22);
      break;
    case 'growl': {
      const ctx = audio.ctx;
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(70, t);
      o.frequency.linearRampToValueAtTime(95, t + 0.5);
      o.frequency.linearRampToValueAtTime(60, t + 0.9);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.15);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 320;
      o.connect(f);
      f.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + 1);
      break;
    }
    case 'build':
      blip(audio, 220, 330, 0.12, 'triangle', 0.16);
      setTimeout(() => blip(audio, 330, 440, 0.14, 'triangle', 0.16), 120);
      noiseHit(audio, 0.1, 1200, 0.12);
      break;
    case 'sleep':
      blip(audio, 440, 220, 0.5, 'sine', 0.1);
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(audio, f, f, 0.3, 'triangle', 0.15), i * 140));
      break;
    case 'die':
      blip(audio, 220, 55, 0.9, 'sawtooth', 0.2);
      break;
    default:
      break;
  }
}

export function updateFireAudio(audio, state, dt) {
  if (!audio.ctx || audio.muted) return;
  audio.crackleTimer -= dt;
  if (audio.crackleTimer > 0) return;
  const nearFire = state.buildings.some(
    (b) => b.kind === 'campfire' && Math.hypot(b.x - state.player.x, b.y - state.player.y) < 320,
  );
  if (!nearFire) return;
  audio.crackleTimer = 0.12 + Math.random() * 0.35;
  noiseHit(audio, 0.05, 3200 + Math.random() * 2000, 0.05 + Math.random() * 0.06);
}
