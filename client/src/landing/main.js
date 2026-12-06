/**
 * Landing page entry point.
 *
 *   scroll ─▶ progress (0..1) ─▶ story.js decides what's happening
 *                              ├▶ scene/ moves the 3D world
 *                              ├▶ sound-engine plays cues
 *                              └▶ status pill + route track update
 */
import { STORY_HOSPITALS, STAGES, stageAt, statusText } from './story.js';
import { SoundEngine } from './audio/sound-engine.js';

const $ = (selector) => document.querySelector(selector);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const INTRO_SECONDS = 2.8;
const BED_HOLD_SECONDS = 15 * 60;

/* ---------- scroll progress ---------- */
let targetProgress = 0;
let progress = 0; // eased toward targetProgress every frame

function readScroll() {
  const scrollable = document.documentElement.scrollHeight - innerHeight - $('.foot').offsetHeight;
  targetProgress = Math.min(1, Math.max(0, scrollY / Math.max(1, scrollable)));
}
addEventListener('scroll', readScroll, { passive: true });
addEventListener('resize', readScroll);
readScroll();

/* ---------- sound ---------- */
const sound = new SoundEngine();
sound.unlockOnFirstGesture(() => {
  $('#soundHint').textContent = 'Scroll to drive';
});

// Sound is on by default; this button turns it off and on again.
const SPEAKER_WAVES = 'M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12';
const SPEAKER_CROSS = 'M17 9l4 6M21 9l-4 6';
$('#soundToggle').addEventListener('click', () => {
  if (!sound.running && !sound.muted) {
    sound.start(); // first click on the button just starts the sound
    return;
  }
  const muted = !sound.muted;
  sound.setMuted(muted);
  $('#soundToggle').setAttribute('aria-pressed', String(!muted));
  $('#soundLabel').textContent = muted ? 'Sound off' : 'Sound on';
  $('#soundWaves').setAttribute('d', muted ? SPEAKER_CROSS : SPEAKER_WAVES);
});

/* ---------- status pill and route track ---------- */
const track = $('#track');
const trackDots = STORY_HOSPITALS.map((hospital) => {
  const dot = document.createElement('i');
  dot.style.left = `${hospital.progress * 100}%`;
  track.appendChild(dot);
  return dot;
});

let heldSince = null;
let lastStage = null;

function holdCountdown() {
  const elapsed = heldSince ? (Date.now() - heldSince) / 1000 : 0;
  const left = Math.max(0, BED_HOLD_SECONDS - Math.floor(elapsed));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

function flashScreen() {
  if (!reducedMotion) $('#flash').animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 700 });
}

function updateStoryUi(p) {
  $('#statusText').textContent = statusText(p);
  $('#trackFill').style.width = `${p * 100}%`;
  trackDots.forEach((dot, i) => {
    dot.classList.toggle('on', p >= STORY_HOSPITALS[i].progress - 0.01);
    dot.classList.toggle('bad', i === 0 || (i === 2 && p >= 0.6));
  });

  const stage = stageAt(p);
  if (stage === lastStage) return;
  if (lastStage !== null) {
    if (stage === STAGES.preAlert) sound.playPreAlert();
    if (stage === STAGES.rerouted) {
      sound.playDeclined();
      flashScreen();
    }
    if (stage === STAGES.arrived) sound.playArrived();
  }
  if (stage >= STAGES.rerouted && !heldSince) heldSince = Date.now();
  lastStage = stage;
}

function heartbeatRate(p) {
  if (p >= 0.97) return 0.9;
  if (p >= 0.6 && p < 0.75) return 2.1; // tense: just declined
  return 1.15;
}

/* ---------- 3D scene (skipped gracefully if WebGL or the CDN is missing) ---------- */
function hasWebGL() {
  const probe = document.createElement('canvas');
  return Boolean(probe.getContext('webgl') || probe.getContext('experimental-webgl'));
}

async function start() {
  let scene = null;
  if (hasWebGL()) {
    try {
      const { createLandingScene } = await import('./scene/index.js');
      scene = createLandingScene($('#scene'), { reducedMotion });
    } catch (error) {
      console.warn('3D scene unavailable, showing the text version.', error);
    }
  }
  if (!scene) document.body.classList.add('nogl');

  const startedAt = performance.now();
  let lastFrame = startedAt;

  function frame(now) {
    const delta = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    const time = Math.max(0, (now - startedAt) / 1000);
    const intro = reducedMotion ? 1 : Math.min(1, time / INTRO_SECONDS);
    progress += (targetProgress - progress) * (1 - Math.exp(-delta * 3.2));

    const { speed } = scene
      ? scene.render({ progress, intro, delta, time, holdCountdown: holdCountdown() })
      : { speed: 0 };
    sound.update({ speed, time, arrived: progress > 0.97 });
    sound.heartbeat(heartbeatRate(progress));
    updateStoryUi(progress);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

start();
