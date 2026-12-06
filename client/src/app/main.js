/**
 * App entry point: wires state, services and views together.
 *
 *   user action ─▶ service changes state ─▶ notifyChange() ─▶ renderAll()
 */
import { state, onChange, resetState } from './state.js';
import { api, connect, isOnline } from './services/api.js';
import { applyRemoteUpdate } from './services/hospitals.js';
import { advanceTrip } from './services/trips.js';
import { startAdmitDischargeSimulator } from './services/admit-discharge-simulator.js';
import { startDemo, stopDemo } from './services/demo.js';
import { receiveAlert, handleAlertAnswered, handleAlertSeen, loadPendingAlerts } from './services/incoming-alerts.js';
import { initCrewMoment, renderCrewMoment } from './views/crew-moment.js';
import { initDeskMoment, renderDeskMoment } from './views/desk-moment.js';
import { initPairPhone } from './views/pair-phone.js';
import { initSignIn } from './views/sign-in.js';
import { initCrewView, renderCrewView, refreshTripCard, updateTripEta, focusHospital } from './views/crew-view.js';
import { initMap, placeAmbulance, renderMap } from './views/map-view.js';
import { initDeskView, renderDeskView } from './views/desk-view.js';
import { renderCommandView } from './views/command-view.js';
import { $, $$ } from './utils/dom.js';
import { forgetNumbers, runCountTweens } from './utils/animate.js';
import { clockTime } from './utils/time.js';

const VIEWS = ['crew', 'desk', 'command'];
let mode = 'Demo'; // 'Live' when the Node server answers

function renderAll() {
  renderCrewMoment();
  renderDeskMoment();
  renderCrewView();
  renderDeskView();
  renderCommandView();
  runCountTweens(document);
  renderTicker();
}

/** One-line "latest event" ticker in the header. */
let lastTickerEntry = null;
function renderTicker() {
  const latest = state.activityLog[0];
  if (!latest || latest === lastTickerEntry) return;
  lastTickerEntry = latest;
  $('#tick').innerHTML = `<span><b class="num">${clockTime(latest.time)}</b> · ${latest.text}</span>`;
}

/* ---------- routing: #crew, #desk, #command ---------- */
function showViewFromHash() {
  const requested = (location.hash || '#crew').slice(1);
  state.view = VIEWS.includes(requested) ? requested : 'crew';
  for (const section of $$('.view')) section.classList.toggle('on', section.id === state.view);
  for (const tab of $$('.tabs a')) {
    tab.setAttribute('aria-current', tab.dataset.view === state.view ? 'page' : 'false');
  }
  if (state.view === 'crew') requestAnimationFrame(renderMap);
  if (state.view === 'command') {
    forgetNumbers('kpi:'); // let the big numbers count up again
    renderCommandView();
    runCountTweens($('#command'));
  }
}

function goToView(view) {
  if (location.hash !== '#' + view) location.hash = view;
  else showViewFromHash();
}

/* ---------- animation loop: moves the ambulance ---------- */
let lastFrame = performance.now();
function animationLoop(now) {
  const elapsed = now - lastFrame;
  lastFrame = now;
  if (state.trip?.status === 'enroute') {
    advanceTrip(elapsed);
    placeAmbulance();
    updateTripEta();
  }
  requestAnimationFrame(animationLoop);
}

function updateClock() {
  $('#clk').textContent = `${mode} · ${clockTime(new Date())}`;
}

/** Live mode: take the server's counts as the truth (after a login, or a refused change). */
async function reloadFromServer() {
  const result = await api.hospitals();
  if (!result?.data || !isOnline()) return; // a guided demo may have started meanwhile
  state.hospitals = result.data;
  renderAll();
  await loadPendingAlerts();
}

/* ---------- start ---------- */
async function start() {
  resetState();
  onChange(renderAll);

  initMap({ onHospitalClick: focusHospital });
  initCrewView();
  initDeskView();
  initCrewMoment();
  initDeskMoment();
  $('#demoBtn').addEventListener('click', () =>
    startDemo(goToView, { onEnd: () => mode === 'Live' && reloadFromServer() }),
  );
  $('#demoStop').addEventListener('click', stopDemo);
  addEventListener('hashchange', showViewFromHash);

  showViewFromHash();
  renderAll();
  updateClock();

  // Live mode if the Node server is running, demo mode otherwise.
  const serverHospitals = await connect({
    onHospitalUpdated: applyRemoteUpdate,
    onAlertCreated: receiveAlert,
    onAlertAnswered: handleAlertAnswered,
    onAlertSeen: handleAlertSeen,
  });
  if (serverHospitals) {
    mode = 'Live';
    state.hospitals = serverHospitals;
    renderAll();
    initSignIn({ onSignedIn: reloadFromServer });
    loadPendingAlerts();
    initPairPhone();
  } else {
    startAdmitDischargeSimulator();
  }

  requestAnimationFrame(animationLoop);
  setInterval(() => {
    updateClock();
    refreshTripCard();
  }, 1000);
  setInterval(() => {
    renderDeskView();
    renderCommandView();
    if (state.trip?.status !== 'enroute') renderCrewView();
  }, 20_000);
}

start();
