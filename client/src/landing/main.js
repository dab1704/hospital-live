/**
 * Landing page entry point.
 *
 *   108 call ─▶ patient picked ─▶ buildStory() ranks the real hospital list
 *                                   │
 *   scroll ─▶ progress (0..1) ──────┼▶ scene/ moves the 3D city and ambulance
 *                                   ├▶ sound-engine plays cues
 *                                   └▶ text slots, status pill and route track
 */
import { PATIENT_TYPES } from '../shared/constants.js';
import { STORY_STOPS, STAGES, buildStory, stageAt, statusText } from './story.js';
import { SoundEngine } from './audio/sound-engine.js';
import { createCallScreen } from './call-screen.js';

const $ = (selector) => document.querySelector(selector);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const BED_HOLD_SECONDS = 15 * 60;
const startedAt = performance.now();
const clock = () => Math.max(0, (performance.now() - startedAt) / 1000);

let story = null; // set once the visitor picks a patient
let scene = null; // stays null without WebGL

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

/* ---------- the 108 call ---------- */
const call = createCallScreen({
  patients: PATIENT_TYPES,
  onAnswered() {
    sound.stopRinging();
    sound.playConnected();
  },
  onPicked(patientKey) {
    sound.stopRinging();
    startStory(patientKey);
  },
});
call.open({ ringing: true });
sound.unlockOnFirstGesture(() => {
  if (call.ringing) sound.startRinging();
});

$('#changePatient').addEventListener('click', () => {
  scrollTo({ top: 0, behavior: 'instant' });
  call.open({ ringing: false });
});

function startStory(patientKey) {
  story = buildStory(patientKey);
  fillSlots(story);
  scrollTo({ top: 0, behavior: 'instant' });
  readScroll();
  progress = 0;
  heldSince = null;
  lastStage = null;
  scene?.setStory(story, clock());
  sound.playIntro();
}

/* ---------- text that depends on the patient ---------- */
const withArticle = (word) => `${/^[AEIOU]/.test(word) ? 'an' : 'a'} ${word}`;
const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function fillSlots(s) {
  const bedWord = s.bed === 'ICU' ? 'ICU' : s.bed.toLowerCase();
  const rankDetail = (entry) => `${s.specialty}, ${s.bed} ${entry.freeBeds} free, ${entry.minutes} min away`;
  const values = {
    patientLabel: s.patient.label,
    pickup: s.pickupName,
    canTake: s.canTake,
    total: s.total,
    bed: s.bed,
    bedPhrase: `${withArticle(bedWord)} bed in a hospital equipped for ${s.specialty.toLowerCase()} care`,
    staleName: s.stale.name,
    staleFree: `${s.bed} ${s.stale.free} free`,
    staleAge: s.stale.age,
    firstRank: `1 ${s.first.name}`,
    firstDetail: rankDetail(s.first),
    secondRank: `2 ${s.second.name}`,
    secondDetail: rankDetail(s.second),
    skippedName: s.skipped.name,
    skippedReason: `${capitalise(s.skipped.reason)}, skipped`,
    firstName: s.first.name,
    firstEta: s.first.minutes,
    findings: s.patient.findings,
    declineReason: s.declineReason,
    secondName: s.second.name,
    secondFree: s.second.freeBeds,
  };
  for (const element of document.querySelectorAll('[data-slot]')) {
    const value = values[element.dataset.slot];
    if (value !== undefined) element.textContent = value;
  }
}

/* ---------- status pill and route track ---------- */
const track = $('#track');
const trackDots = STORY_STOPS.map((stop) => {
  const dot = document.createElement('i');
  dot.style.left = `${stop * 100}%`;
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
  $('#statusText').textContent = statusText(p, story);
  $('#trackFill').style.width = `${p * 100}%`;
  trackDots.forEach((dot, i) => {
    dot.classList.toggle('on', p >= STORY_STOPS[i] - 0.01);
    dot.classList.toggle('bad', i < 2 || (i === 2 && p >= 0.6));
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
  if (hasWebGL()) {
    try {
      const { createLandingScene } = await import('./scene/index.js');
      scene = createLandingScene($('#scene'), { reducedMotion });
      if (story) scene.setStory(story, clock()); // the visitor was quicker than the download
    } catch (error) {
      console.warn('3D scene unavailable, showing the text version.', error);
    }
  }
  if (!scene) document.body.classList.add('nogl');

  let lastFrame = clock();
  function frame() {
    const time = clock();
    const delta = Math.min(0.05, time - lastFrame);
    lastFrame = time;
    progress += (targetProgress - progress) * (1 - Math.exp(-delta * 3.2));

    const { speed } = scene ? scene.render({ progress, delta, time, holdCountdown: holdCountdown() }) : { speed: 0 };
    if (story) {
      sound.update({ speed, time, arrived: progress > 0.97 });
      sound.heartbeat(heartbeatRate(progress));
      updateStoryUi(progress);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

start();
