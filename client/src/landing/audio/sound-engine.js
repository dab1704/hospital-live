/**
 * Every sound on the landing page, generated live with the Web Audio API
 * (no audio files).
 *
 * The background is Aureon's cinematic sound (github.com/RMP2005/Aureon,
 * MIT licence, (c) 2026 Mayank Prakash), the same as the app uses:
 *   drone  three detuned sines (48, 48.7 and 96 Hz) through a dark 220 Hz
 *          low-pass: the hum of a city at night
 *   siren  a 700 Hz sine swept +-190 Hz by a slow 0.16 Hz triangle LFO and
 *          band-passed at 750 Hz, so it sounds far away; it gets louder
 *          while the ambulance is driving and fades out when it arrives
 *
 * The story cues on top (call ringtone, pre-alert, decline, arrival) are
 * short, quiet tones, so nothing jumps out of the speakers.
 *
 * Browsers only allow audio after a click, tap or key press, so call
 * `unlockOnFirstGesture()` once and the engine starts on the first one.
 * `setMuted(true)` silences everything without stopping the engine.
 */

const MASTER_LEVEL = 0.62;
const SIREN_LEVEL = 0.035; // at full intensity; Aureon's value

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.running = false;
    this.muted = false;
    this.arrived = false;
  }

  /** Build the audio graph. Safe to call more than once. */
  init() {
    if (this.ctx) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0; // fades in once started
    this.master.connect(ctx.destination);

    // city drone
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 220;
    lowpass.Q.value = 0.4;
    const droneLevel = ctx.createGain();
    droneLevel.gain.value = 0.14;
    lowpass.connect(droneLevel).connect(this.master);
    for (const [frequency, detune, level] of [
      [48, -6, 0.5],
      [48.7, 5, 0.5],
      [96, 0, 0.3],
    ]) {
      const osc = ctx.createOscillator();
      osc.frequency.value = frequency;
      osc.detune.value = detune;
      const gain = ctx.createGain();
      gain.gain.value = level;
      osc.connect(gain).connect(lowpass);
      osc.start();
    }

    // distant siren
    const siren = ctx.createOscillator();
    siren.frequency.value = 700;
    const lfo = ctx.createOscillator();
    lfo.type = 'triangle';
    lfo.frequency.value = 0.16;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 190;
    lfo.connect(lfoDepth).connect(siren.frequency);
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 750;
    bandpass.Q.value = 2.2;
    this.sirenLevel = ctx.createGain();
    this.sirenLevel.gain.value = 0;
    siren.connect(bandpass).connect(this.sirenLevel).connect(this.master);
    siren.start();
    lfo.start();
  }

  /** Try to start now, and again on the first click / tap / key press. */
  unlockOnFirstGesture(onStarted) {
    const events = ['pointerdown', 'keydown', 'touchend', 'click', 'wheel'];
    const tryStart = (event) => {
      // the sound button handles its own clicks (see start())
      if (this.muted || event?.target?.closest?.('[data-sound-toggle]')) return;
      try {
        this.init();
        const resumed = this.ctx.resume();
        const check = () => {
          if (this.ctx.state !== 'running' || this.running) return;
          this.running = true;
          this.master.gain.setTargetAtTime(MASTER_LEVEL, this.ctx.currentTime, 0.9);
          events.forEach((name) => removeEventListener(name, tryStart, true));
          onStarted?.();
        };
        resumed?.then?.(check);
        check();
      } catch {
        /* audio not available: the page works silently */
      }
    };
    events.forEach((name) => addEventListener(name, tryStart, { capture: true, passive: true }));
    this.start = () => tryStart();
    tryStart();
  }

  /** Mute or unmute everything, with a short fade so it doesn't click. */
  setMuted(muted) {
    this.muted = muted;
    if (!muted && !this.running) this.start?.();
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, this.ctx.currentTime, 0.2);
  }

  /**
   * Called every frame. `speed` is 0..1 (how fast the ambulance moves);
   * the siren follows it, and fades out once `arrived` is true.
   */
  update({ speed, arrived }) {
    if (!this.running) return;
    this.arrived = arrived;
    const intensity = arrived ? 0 : 0.35 + 0.65 * speed;
    this.sirenLevel.gain.setTargetAtTime(intensity * SIREN_LEVEL, this.ctx.currentTime, arrived ? 1.5 : 0.6);
  }

  /** A soft sine note. Every cue below is made of these. */
  tone(frequency, duration, { volume = 0.06, delay = 0 } = {}) {
    if (!this.running) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  /* ---------- story cues ---------- */

  /** Phone ringtone for the 108 call screen: two soft bursts until stopRinging(). */
  startRinging() {
    if (this.ringTimer) return;
    const ring = () => {
      for (let burst = 0; burst < 2; burst++) {
        for (let i = 0; i < 6; i++) {
          this.tone(i % 2 ? 1180 : 940, 0.06, { volume: 0.05, delay: burst * 0.5 + i * 0.06 });
        }
      }
    };
    ring();
    this.ringTimer = setInterval(ring, 2200);
  }

  stopRinging() {
    clearInterval(this.ringTimer);
    this.ringTimer = null;
  }

  /** Short "line connected" blip after answering. */
  playConnected() {
    this.tone(880, 0.1);
    this.tone(1320, 0.14, { delay: 0.1 });
  }

  /** The story starts: one low note under the drone. */
  playIntro() {
    this.tone(220, 1.6, { volume: 0.08 });
  }

  /** Pre-alert sent: two rising notes, like a message going out. */
  playPreAlert() {
    this.tone(660, 0.25);
    this.tone(990, 0.35, { delay: 0.18 });
  }

  /** Hospital declined: two falling notes. */
  playDeclined() {
    this.tone(520, 0.4, { volume: 0.07 });
    this.tone(390, 0.6, { volume: 0.07, delay: 0.25 });
  }

  /** Arrived: a calm three-note chime while the siren fades out. */
  playArrived() {
    this.tone(660, 1.2);
    this.tone(880, 1.4, { volume: 0.05, delay: 0.15 });
    this.tone(1320, 1.8, { volume: 0.04, delay: 0.3 });
  }
}
