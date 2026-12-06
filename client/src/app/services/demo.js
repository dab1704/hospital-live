/**
 * The 25-second guided demo: a scripted run of a stroke call that gets
 * declined once and re-routed. Each step runs at a time offset and shows
 * a caption in the banner at the bottom of the screen.
 *
 * In live mode the demo is a rehearsal: it runs on sample data in this
 * browser only and sends nothing to the server, then `onEnd` reloads the
 * real counts.
 */
import { state, notifyChange, resetState } from '../state.js';
import { rankForCurrentPatient } from './ranking-context.js';
import { answerPreAlert, sendPreAlert } from './trips.js';
import { setRehearsal } from './api.js';
import { $ } from '../utils/dom.js';

let timers = [];
let endDemo = () => {};

function demoSteps(goToView) {
  return [
    [
      0,
      () => {
        resetState();
        state.simulationRunning = false;
        Object.assign(state, { patientKey: 'stroke', areaKey: 'wf', night: false });
        $('#area').value = 'wf';
        goToView('crew');
        notifyChange();
      },
      'Stroke signs in Whitefield at 6:10 pm. The crew taps Stroke.',
    ],
    [
      3500,
      () => {},
      'Vydehi is closest, but it has no stroke ICU and its data is 75 minutes old. HospitalLive skips it and ranks the rest.',
    ],
    [
      8000,
      () => sendPreAlert(rankForCurrentPatient().eligible[0].hospital.id, { autoAnswer: false, fast: true }),
      'One tap sends a pre-alert to the top hospital and holds the bed for 15 minutes.',
    ],
    [11500, () => goToView('desk'), 'The hospital desk sees the patient before the ambulance arrives.'],
    [
      14000,
      () => answerPreAlert(false, 'ICU bed taken by an internal transfer'),
      'The desk declines: the bed was just taken. No phone calls, no wasted trip.',
    ],
    [16500, () => goToView('crew'), 'HospitalLive re-routes to the next best hospital on its own.'],
    [19000, () => answerPreAlert(true), 'Accepted in seconds. The ambulance is on its way, the ED is preparing.'],
    [
      25500,
      () => {
        state.simulationRunning = true;
      },
      'Done. Every number here is synthetic. In the real build the counts come from hospital admit and discharge events.',
    ],
  ];
}

const hideBanner = () => $('#demo').classList.toggle('on', false);

export function stopDemo() {
  timers.forEach(clearTimeout);
  timers = [];
  state.simulationRunning = true;
  hideBanner();
  endDemo();
}

function restartProgressBar() {
  const bar = $('#demoBar');
  bar.style.transition = 'none';
  bar.style.width = '0';
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      bar.style.transition = 'width 26s linear';
      bar.style.width = '100%';
    }),
  );
}

export function startDemo(goToView, { onEnd = () => {} } = {}) {
  stopDemo();
  setRehearsal(true);
  endDemo = () => {
    endDemo = () => {};
    setRehearsal(false);
    onEnd();
  };
  $('#demo').classList.add('on');
  restartProgressBar();
  const steps = demoSteps(goToView);
  steps.forEach(([delay, action, caption], index) => {
    timers.push(
      setTimeout(() => {
        action();
        $('#demoStep').textContent = `${index + 1} of ${steps.length}`;
        $('#demoTxt').textContent = caption;
      }, delay),
    );
  });
  timers.push(setTimeout(stopDemo, 33_000));
}
