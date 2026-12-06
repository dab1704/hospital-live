/**
 * Short alert sounds for the app, generated with the Web Audio API.
 * Browsers only play audio after the user has clicked something on the page,
 * so the first sound may be silent; every one after that plays.
 */
let ctx = null;

function tone(frequency, startDelay, duration, wave = 'sine', volume = 0.15) {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  const start = ctx.currentTime + startDelay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

const safely = (play) => () => {
  try {
    play();
  } catch {
    /* no audio available */
  }
};

/** Rising two-note ping: a new pre-alert has arrived. */
export const playIncoming = safely(() => {
  tone(880, 0, 0.25);
  tone(1320, 0.18, 0.4);
  tone(880, 0.6, 0.25);
  tone(1320, 0.78, 0.4);
});

/** Falling square-wave alarm: a hospital declined. */
export const playDeclined = safely(() => {
  [0, 0.2, 0.4].forEach((delay) => tone(520 - delay * 300, delay, 0.18, 'square', 0.08));
});

/** Soft chime: accepted. */
export const playAccepted = safely(() => {
  tone(660, 0, 0.6);
  tone(990, 0.12, 0.8, 'sine', 0.1);
});

/** Urgent hi-lo alarm for an incoming ambulance. Call repeatedly while it should ring. */
export const playAlarm = safely(() => {
  [0, 0.32, 0.64, 0.96].forEach((delay, i) => tone(i % 2 ? 740 : 988, delay, 0.28, 'triangle', 0.12));
});

/** Heavy "clunk" when a bed is locked. */
export const playLock = safely(() => {
  tone(140, 0, 0.18, 'square', 0.12);
  tone(90, 0.05, 0.3, 'sine', 0.2);
  tone(1320, 0.12, 0.25, 'sine', 0.06);
});
