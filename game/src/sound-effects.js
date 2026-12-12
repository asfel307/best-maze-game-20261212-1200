// Sound effects for Glowhedge: tiny WebAudio chimes synthesised in code.
// No audio files, no network. The context is created lazily on the first
// user gesture, as browsers require, and everything can be muted.

let audioCtx = null;
let muted = false;

export function setMuted(value) {
  muted = value;
}

export function isMuted() {
  return muted;
}

function ensureContext() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  audioCtx = new AC();
  return audioCtx;
}

// One soft sine/triangle note with a gentle decay envelope.
function playNote(freq, delaySec, lengthSec, volume, type = 'sine') {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx) return;
  const t0 = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + lengthSec);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + lengthSec + 0.05);
}

export function playStepSound(inPuddle) {
  playNote(inPuddle ? 190 : 320, 0, 0.07, 0.035, 'triangle');
}

export function playBumpSound() {
  playNote(120, 0, 0.09, 0.05, 'triangle');
}

export function playGemSound() {
  playNote(880, 0, 0.14, 0.06);
  playNote(1318, 0.06, 0.18, 0.05);
}

export function playKeySound() {
  playNote(659, 0, 0.16, 0.07);
  playNote(988, 0.1, 0.22, 0.07);
  playNote(1318, 0.2, 0.3, 0.06);
}

export function playFlaskSound() {
  playNote(523, 0, 0.14, 0.06, 'triangle');
  playNote(784, 0.09, 0.2, 0.06, 'triangle');
}

export function playPulseSound() {
  playNote(440, 0, 0.35, 0.045);
  playNote(660, 0.08, 0.35, 0.035);
}

export function playChalkSound() {
  playNote(1500, 0, 0.05, 0.03, 'triangle');
}

export function playCaughtSound() {
  playNote(392, 0, 0.2, 0.08, 'triangle');
  playNote(311, 0.14, 0.28, 0.08, 'triangle');
}

export function playLockedSound() {
  playNote(233, 0, 0.12, 0.06, 'square');
  playNote(233, 0.16, 0.12, 0.05, 'square');
}

export function playLevelClearSound() {
  [523, 659, 784, 1046].forEach((f, i) => playNote(f, i * 0.11, 0.32, 0.07));
}

export function playVictorySound() {
  [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => playNote(f, i * 0.13, 0.4, 0.07));
}

export function playGameOverSound() {
  [440, 392, 330, 262].forEach((f, i) => playNote(f, i * 0.18, 0.4, 0.07, 'triangle'));
}
