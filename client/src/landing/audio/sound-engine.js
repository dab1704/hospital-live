/**
 * Every sound on the landing page, generated live with the Web Audio API.
 * No audio files: the siren is oscillators swept by a slow oscillator (LFO),
 * the horn is three brassy notes, the screech is filtered noise.
 *
 * Browsers only allow audio after a click, tap or key press, so call
 * `unlockOnFirstGesture()` once and the engine starts on the first one.
 * `setMuted(true)` silences everything without stopping the engine.
 *
 * Signal chain:
 *   sounds ─▶ out ─┬─────────────▶ master ─▶ compressor ─▶ speakers
 *                  └─▶ reverb ─▶ ┘
 */

const SIREN_MODES = {
  wail: { wave: 'triangle', rate: 0.38, depth: 380 }, // slow rise and fall
  yelp: { wave: 'triangle', rate: 4.2, depth: 330 }, // fast, when scrolling hard
  hilo: { wave: 'square', rate: 0.85, depth: 150 }, // two-tone, when stopped
};

function noiseBuffer(ctx, seconds) {
  const buffer = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.running = false;
    this.muted = false;
    this.mode = '';
    this.sirenStopped = false;
    this.nextHeartbeatAt = 0;
  }

  /** Build the audio graph. Safe to call more than once. */
  init() {
    if (this.ctx) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    limiter.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.connect(limiter);

    // a 2.8 s street-echo reverb made from decaying noise
    const impulse = noiseBuffer(ctx, 2.8);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < data.length; i++) data[i] *= (1 - i / data.length) ** 3.2;
    }
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse;
    const reverbLevel = ctx.createGain();
    reverbLevel.gain.value = 0.45;
    reverb.connect(reverbLevel).connect(this.master);

    this.out = ctx.createGain();
    this.out.connect(this.master);
    this.out.connect(reverb);

    this.buildSiren();
    this.buildEngine();
    this.setSirenMode('wail');
  }

  buildSiren() {
    const ctx = this.ctx;
    const shaper = ctx.createWaveShaper(); // adds the raspy loudspeaker sound
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 512 - 1) * 3.2);
    shaper.curve = curve;

    const hornResonance = ctx.createBiquadFilter();
    Object.assign(hornResonance, { type: 'peaking' });
    hornResonance.frequency.value = 1300;
    hornResonance.Q.value = 1.4;
    hornResonance.gain.value = 9;
    const lowpass = ctx.createBiquadFilter();
    lowpass.frequency.value = 3600;

    this.sirenLevel = ctx.createGain();
    this.sirenLevel.gain.value = 0;
    this.panner = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    shaper.connect(hornResonance).connect(lowpass).connect(this.sirenLevel).connect(this.panner).connect(this.out);

    this.lfo = ctx.createOscillator();
    this.lfoDepth = ctx.createGain();
    this.lfo.connect(this.lfoDepth);

    // two detuned saws plus a square an octave down
    this.sirenOscillators = [
      { wave: 'sawtooth', detune: 0, level: 0.5 },
      { wave: 'sawtooth', detune: 9, level: 0.5 },
      { wave: 'square', detune: -1200, level: 0.25 },
    ].map(({ wave, detune, level }) => {
      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.value = 980;
      osc.detune.value = detune;
      osc.baseDetune = detune;
      this.lfoDepth.connect(osc.frequency);
      const gain = ctx.createGain();
      gain.gain.value = level;
      osc.connect(gain).connect(shaper);
      osc.start();
      return osc;
    });
    this.lfo.start();
  }

  buildEngine() {
    const ctx = this.ctx;
    this.engineLevel = ctx.createGain();
    this.engineLevel.gain.value = 0;
    const lowpass = ctx.createBiquadFilter();
    lowpass.frequency.value = 240;
    lowpass.connect(this.engineLevel).connect(this.out);

    this.engineOscillators = [1, 1.51].map((ratio) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 42 * ratio;
      osc.ratio = ratio;
      osc.connect(lowpass);
      osc.start();
      return osc;
    });
    const rumble = ctx.createBufferSource();
    rumble.buffer = noiseBuffer(ctx, 2);
    rumble.loop = true;
    const rumbleLevel = ctx.createGain();
    rumbleLevel.gain.value = 0.25;
    rumble.connect(rumbleLevel).connect(lowpass);
    rumble.start();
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

  /** Mute or unmute everything. Fades over ~0.1 s so it doesn't click. */
  setMuted(muted) {
    this.muted = muted;
    if (!muted && !this.running) this.start?.();
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.1);
  }

  setSirenMode(name) {
    if (!this.ctx || this.mode === name || this.sirenStopped) return;
    this.mode = name;
    const { wave, rate, depth } = SIREN_MODES[name];
    const now = this.ctx.currentTime;
    this.lfo.type = wave;
    this.lfo.frequency.setTargetAtTime(rate, now, 0.1);
    this.lfoDepth.gain.setTargetAtTime(depth, now, 0.1);
  }

  /**
   * Called every frame. `speed` is 0..1 (how fast the ambulance moves),
   * `time` is seconds since load, `arrived` winds the siren down.
   */
  update({ speed, time, arrived }) {
    if (!this.running) return;
    const now = this.ctx.currentTime;
    this.setSirenMode(speed > 0.55 ? 'yelp' : speed > 0.08 ? 'wail' : 'hilo');
    this.sirenLevel.gain.setTargetAtTime(arrived ? 0 : 0.12 + speed * 0.16, now, arrived ? 0.9 : 0.15);
    this.panner.pan?.setTargetAtTime(Math.sin(time * 0.9) * 0.35 * (0.3 + speed), now, 0.1);

    // a small pitch bend that sounds like the Doppler effect of a passing siren
    const bend = arrived ? -500 : Math.sin(time * 0.9) * -60 * speed;
    for (const osc of this.sirenOscillators) osc.detune.setTargetAtTime(osc.baseDetune + bend, now, 0.2);

    this.engineLevel.gain.setTargetAtTime(0.1 + speed * 0.2, now, 0.2);
    for (const osc of this.engineOscillators) osc.frequency.setTargetAtTime((38 + speed * 60) * osc.ratio, now, 0.2);
  }

  /** Patient-monitor beep; faster while the story is tense. */
  heartbeat(beatsPerSecond) {
    if (!this.running) return;
    const nowMs = performance.now();
    if (nowMs < this.nextHeartbeatAt) return;
    this.nextHeartbeatAt = nowMs + 1000 / beatsPerSecond;
    this.tone(1046, 0.09, { volume: 0.06, dry: true });
  }

  /* ---------- one-shot effects ---------- */

  tone(frequency, duration, { wave = 'sine', volume = 0.18, delay = 0, dry = false } = {}) {
    if (!this.running) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(dry ? this.master : this.out);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  chime() {
    this.tone(880, 1.4);
    this.tone(1320, 1.6, { volume: 0.12, delay: 0.14 });
    this.tone(1760, 1.9, { volume: 0.09, delay: 0.28 });
  }

  airHorn(duration = 0.9, delay = 0) {
    if (!this.running) return;
    const start = this.ctx.currentTime + delay;
    const gain = this.ctx.createGain();
    const lowpass = this.ctx.createBiquadFilter();
    lowpass.frequency.value = 1800;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.32, start + 0.04);
    gain.gain.setValueAtTime(0.32, start + duration - 0.12);
    gain.gain.linearRampToValueAtTime(0, start + duration);
    for (const frequency of [233, 277, 349]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(frequency * 0.94, start);
      osc.frequency.linearRampToValueAtTime(frequency, start + 0.08);
      osc.connect(lowpass);
      osc.start(start);
      osc.stop(start + duration + 0.05);
    }
    lowpass.connect(gain).connect(this.out);
  }

  tyreScreech(duration = 1.3) {
    if (!this.running) return;
    const ctx = this.ctx;
    const start = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer(ctx, duration + 0.1);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 14;
    band.frequency.setValueAtTime(2900, start);
    band.frequency.linearRampToValueAtTime(2100, start + duration);
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 23;
    const wobbleDepth = ctx.createGain();
    wobbleDepth.gain.value = 260;
    wobble.connect(wobbleDepth).connect(band.frequency);
    wobble.start(start);
    wobble.stop(start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.9, start + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    noise.connect(band).connect(gain).connect(this.out);
    noise.start(start);
  }

  whoosh() {
    if (!this.running) return;
    const ctx = this.ctx;
    const start = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer(ctx, 1.3);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.2;
    band.frequency.setValueAtTime(250, start);
    band.frequency.exponentialRampToValueAtTime(3200, start + 1);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.5, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 1.3);
    noise.connect(band).connect(gain).connect(this.out);
    noise.start(start);
  }

  boom() {
    if (!this.running) return;
    const start = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(110, start);
    osc.frequency.exponentialRampToValueAtTime(32, start + 1.2);
    gain.gain.setValueAtTime(0.7, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 1.4);
    osc.connect(gain).connect(this.out);
    osc.start(start);
    osc.stop(start + 1.5);
  }

  /* ---------- story cues ---------- */

  /** Phone ringtone for the 108 call screen: two-tone bursts until stopRinging(). */
  startRinging() {
    if (this.ringTimer) return;
    const ring = () => {
      if (!this.running) return;
      for (let burst = 0; burst < 2; burst++) {
        for (let i = 0; i < 8; i++) {
          const delay = burst * 0.55 + i * 0.05;
          this.tone(i % 2 ? 1180 : 940, 0.045, { wave: 'square', volume: 0.05, delay, dry: true });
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
    this.tone(880, 0.08, { volume: 0.12, dry: true });
    this.tone(1320, 0.12, { volume: 0.12, delay: 0.1, dry: true });
  }

  playIntro() {
    this.whoosh();
    setTimeout(() => this.tyreScreech(), 350);
    setTimeout(() => {
      this.boom();
      this.airHorn(0.7);
    }, 1100);
  }

  playPreAlert() {
    this.airHorn(0.35);
    this.airHorn(0.35, 0.45);
    this.tone(660, 0.4, { volume: 0.12, delay: 0.9 });
  }

  playDeclined() {
    this.boom();
    this.airHorn(0.5);
    this.airHorn(0.9, 0.6);
    [0, 0.22, 0.44].forEach((offset) => this.tone(740, 0.16, { wave: 'square', volume: 0.07, delay: 1.6 + offset }));
    setTimeout(() => this.chime(), 2400);
  }

  playArrived() {
    this.chime();
    this.sirenStopped = true;
    if (this.ctx) this.lfoDepth.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
  }
}
