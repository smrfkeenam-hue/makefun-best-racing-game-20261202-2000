// Procedural audio: engine hum that follows revs, countdown beeps, a boost
// whoosh and a finish jingle. No audio files, everything is oscillators.

let context = null;
let engineOsc = null;
let engineGain = null;
let muted = false;

export function ensureAudio() {
  if (context) {
    if (context.state === "suspended") context.resume();
    return;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  context = new AudioCtor();
  engineOsc = context.createOscillator();
  engineOsc.type = "sawtooth";
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 720;
  engineGain = context.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(filter).connect(engineGain).connect(context.destination);
  engineOsc.start();
}

export function setEngineSound(speedRatio, throttle, boosting) {
  if (!context || muted) return;
  const revs = 55 + speedRatio * 190 + throttle * 28 + (boosting ? 46 : 0);
  engineOsc.frequency.setTargetAtTime(revs, context.currentTime, 0.05);
  engineGain.gain.setTargetAtTime(0.028 + throttle * 0.03, context.currentTime, 0.08);
}

export function silenceEngine() {
  if (!context) return;
  engineGain.gain.setTargetAtTime(0, context.currentTime, 0.1);
}

function blip(frequency, seconds, type = "square", volume = 0.08, when = 0) {
  if (!context || muted) return;
  const start = context.currentTime + when;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain).connect(context.destination);
  osc.start(start);
  osc.stop(start + seconds + 0.02);
}

export function countdownBeep(final) {
  blip(final ? 880 : 440, final ? 0.55 : 0.22, "square", 0.09);
}

export function boostWhoosh() {
  if (!context || muted) return;
  const start = context.currentTime;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(240, start);
  osc.frequency.exponentialRampToValueAtTime(980, start + 0.35);
  gain.gain.setValueAtTime(0.05, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
  osc.connect(gain).connect(context.destination);
  osc.start(start);
  osc.stop(start + 0.45);
}

export function scrapeNoise() {
  blip(140 + Math.random() * 90, 0.12, "triangle", 0.05);
}

export function finishJingle() {
  [523, 659, 784, 1047].forEach((note, i) => blip(note, 0.34, "triangle", 0.09, i * 0.14));
}

export function toggleMute() {
  muted = !muted;
  if (muted) silenceEngine();
  return muted;
}
