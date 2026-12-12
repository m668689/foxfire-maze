// Procedural sound, no audio assets: every effect is synthesised with WebAudio when it
// plays. The context is created on the first user gesture (browsers require one); until
// then every call is a silent no-op.

let ctx = null;
let muted = false;

function ensure() {
  if (ctx !== null) return ctx;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    ctx = new AudioContext();
  } catch {
    return null;
  }
  return ctx;
}

export function unlockAudio() {
  const ac = ensure();
  if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type, gain, when = 0, slideTo = null) {
  const ac = ensure();
  if (!ac || muted) return;
  const t0 = ac.currentTime + when;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp);
  amp.connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, gain, freq) {
  const ac = ensure();
  if (!ac || muted) return;
  const t0 = ac.currentTime;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = freq;
  const amp = ac.createGain();
  amp.gain.value = gain;
  src.connect(filter);
  filter.connect(amp);
  amp.connect(ac.destination);
  src.start(t0);
}

/** A soft footstep on dry leaves. */
export function playStep() {
  noise(0.07, 0.12, 900);
}

/** A wall bump: a low thud, and nothing more. */
export function playBump() {
  tone(90, 0.12, 'sine', 0.18, 0, 55);
}

/** A wisp caught: two bright chimes, a fifth apart. */
export function playWisp() {
  tone(880, 0.28, 'sine', 0.14);
  tone(1318, 0.34, 'sine', 0.1, 0.07);
}

/** The exit gate opening: a rising chord, low to high. */
export function playGate() {
  tone(262, 0.5, 'triangle', 0.12);
  tone(330, 0.5, 'triangle', 0.12, 0.09);
  tone(392, 0.6, 'triangle', 0.12, 0.18);
  tone(523, 0.7, 'sine', 0.14, 0.27);
}

/** A level cleared: a short foxfire fanfare. */
export function playWin() {
  tone(523, 0.22, 'triangle', 0.14);
  tone(659, 0.22, 'triangle', 0.14, 0.11);
  tone(784, 0.3, 'triangle', 0.14, 0.22);
  tone(1047, 0.55, 'sine', 0.16, 0.33);
}
