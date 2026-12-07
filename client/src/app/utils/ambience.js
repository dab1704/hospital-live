/**
 * Background sound for the app: a low city drone and a distant siren,
 * generated live with the Web Audio API (no audio files).
 *
 * The sound design is Aureon's cinematic audio (github.com/RMP2005/Aureon,
 * MIT licence, (c) 2026 Mayank Prakash), ported to plain JavaScript:
 *   drone  three detuned sine oscillators (48, 48.7 and 96 Hz) through a
 *          dark 220 Hz low-pass, always there once sound is on
 *   siren  a 700 Hz sine swept +-190 Hz by a slow 0.16 Hz triangle LFO,
 *          band-passed at 750 Hz so it sounds far away; its level follows
 *          how close an ambulance is to the moment (see setSirenLevel)
 *
 * Browsers only allow audio after a click, tap or key press, so the sound
 * starts on the first one unless the user has switched it off. The choice
 * is remembered in localStorage. The short alert cues stay in beep.js.
 */
const STORAGE_KEY = 'hl-sound';
const GESTURES = ['pointerdown', 'keydown', 'touchstart'];

let ctx = null;
let master = null;
let sirenGain = null;
let on = false;
let sirenLevel = 0;
let button = null;

function build() {
  if (ctx) return;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  ctx = new Context();

  master = ctx.createGain();
  master.gain.value = 0; // every switch-on fades in from silence
  master.connect(ctx.destination);

  // city drone
  const droneGain = ctx.createGain();
  droneGain.gain.value = 0.14;
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 220;
  lowpass.Q.value = 0.4;
  droneGain.connect(lowpass).connect(master);
  for (const [frequency, detune, level] of [
    [48, -6, 0.5],
    [48.7, 5, 0.5],
    [96, 0, 0.3],
  ]) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    osc.detune.value = detune;
    const gain = ctx.createGain();
    gain.gain.value = level;
    osc.connect(gain).connect(droneGain);
    osc.start();
  }

  // distant two-tone siren
  sirenGain = ctx.createGain();
  sirenGain.gain.value = 0;
  const bandpass = ctx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.value = 750;
  bandpass.Q.value = 2.2;
  sirenGain.connect(bandpass).connect(master);
  const wail = ctx.createOscillator();
  wail.type = 'sine';
  wail.frequency.value = 700;
  const lfo = ctx.createOscillator();
  lfo.type = 'triangle';
  lfo.frequency.value = 0.16;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 190;
  lfo.connect(lfoDepth).connect(wail.frequency);
  wail.connect(sirenGain);
  wail.start();
  lfo.start();
}

function renderButton() {
  if (!button) return;
  button.textContent = on ? 'Sound on' : 'Sound off';
  button.setAttribute('aria-pressed', String(on));
}

function switchOn() {
  build();
  if (!ctx) return;
  on = true;
  renderButton();
  ctx.resume().then(() => {
    if (!on) return;
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.setTargetAtTime(0.62, t + 0.05, 0.9);
    applySiren();
  });
}

function switchOff() {
  on = false;
  renderButton();
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.cancelScheduledValues(t);
  master.gain.setValueAtTime(master.gain.value, t);
  master.gain.linearRampToValueAtTime(0, t + 0.08);
  setTimeout(() => !on && ctx.suspend().catch(() => {}), 120);
}

function applySiren() {
  if (!ctx || !sirenGain || ctx.state !== 'running') return;
  sirenGain.gain.setTargetAtTime(sirenLevel * 0.035, ctx.currentTime, 0.6);
}

/** 0 = no siren, 1 = full (still distant). Smoothly fades to the new level. */
export function setSirenLevel(level) {
  sirenLevel = Math.max(0, Math.min(1, level));
  applySiren();
}

export function initAmbience(soundButton) {
  button = soundButton;
  button.addEventListener('click', () => {
    if (on) switchOff();
    else switchOn();
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  });
  renderButton();

  if (localStorage.getItem(STORAGE_KEY) === 'off') return;
  const startOnGesture = (event) => {
    for (const name of GESTURES) removeEventListener(name, startOnGesture, true);
    if (event.target === button || button.contains(event.target)) return; // the button decides itself
    if (!on) switchOn();
  };
  for (const name of GESTURES) addEventListener(name, startOnGesture, { capture: true, passive: true });
}
