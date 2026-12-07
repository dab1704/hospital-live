/**
 * Laptop "reception" for the two-screen demo: app.html?login=reception
 *
 * The phone is the ambulance and picks a hospital; the laptop should receive
 * it, whichever hospital that is. So the laptop listens as city command (which
 * hears every pre-alert), and when one arrives it signs itself in as that
 * hospital's desk, and the full-screen INCOMING AMBULANCE appears.
 * After the desk answers it goes back to listening, and so also catches the
 * pre-alert the phone re-routes to the next hospital after a decline.
 *
 * Demo only: it uses the shared demo password, like the ?login= links.
 */
import { api, currentUser, logIn, DEMO_PASSWORD } from './api.js';
import { $ } from '../utils/dom.js';

const KEY = 'hospitallive.reception';
const BACK_TO_LISTENING_MS = 3000; // after the desk's answer screen has closed

let onSignedIn = async () => {};
let busy = Promise.resolve();

export const inReception = () => sessionStorage.getItem(KEY) === 'on';

function renderBadge() {
  let badge = $('#receptionBadge');
  if (!inReception()) return badge?.remove();
  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'receptionBadge';
    badge.className = 'reception-badge';
    document.body.append(badge);
  }
  const user = currentUser();
  badge.innerHTML =
    user?.role === 'desk'
      ? `<span class="dot"></span>Reception · ${user.name}`
      : `<span class="dot"></span>Reception · waiting for an ambulance's pre-alert`;
}

/** Run one sign-in change at a time, so two quick alerts can't race. */
function queue(task) {
  busy = busy.then(task).catch(() => {});
  return busy;
}

async function signInAs(username) {
  if (currentUser()?.username === username) return;
  const result = await logIn(username, DEMO_PASSWORD);
  if (!result?.data) return;
  location.hash = 'desk';
  await onSignedIn(); // reload counts, and for a desk its waiting pre-alerts
  renderBadge();
}

/**
 * Listening as command: if an ambulance is waiting for an answer right now,
 * open that hospital's desk. Only each ambulance's newest pre-alert counts:
 * older ones it already gave up on (it re-routes after waiting) may still
 * say "pending" until their 15-minute hold runs out.
 */
async function catchUp() {
  const result = await api.alerts();
  const newestByUnit = new Map();
  for (const alert of result?.data ?? []) {
    const known = newestByUnit.get(alert.unit);
    if (!known || alert.createdAt > known.createdAt) newestByUnit.set(alert.unit, alert);
  }
  const waiting = [...newestByUnit.values()]
    .filter((alert) => alert.status === 'pending')
    .sort((a, b) => b.createdAt - a.createdAt);
  if (waiting[0]) await signInAs(`desk-${waiting[0].hospitalId}`);
}

/**
 * Start reception on this tab (from the ?login=reception link).
 * @param reload  reloads data for the current login (main.js reloadFromServer)
 */
export function startReception(reload) {
  sessionStorage.setItem(KEY, 'on');
  return resumeReception(reload, { listen: true });
}

/** A normal sign-in or sign-out on this tab ends reception. */
export function stopReception() {
  sessionStorage.removeItem(KEY);
  renderBadge();
}

/** On page load: carry on if this tab is in reception. */
export function resumeReception(reload, { listen = false } = {}) {
  onSignedIn = reload;
  if (!inReception()) return;
  renderBadge();
  return queue(async () => {
    if (listen || !currentUser()) await signInAs('command');
    if (currentUser()?.role === 'command') await catchUp();
  });
}

/**
 * A pre-alert arrived on this tab. In reception, switch to that hospital's
 * desk (which then loads it). Returns false when reception isn't on, so the
 * caller shows the alert the normal way.
 */
export function receiveInReception(alert) {
  if (!inReception()) return false;
  const user = currentUser();
  if (user?.role === 'desk' && user.hospitalId === alert.hospitalId) return false;
  queue(() => signInAs(`desk-${alert.hospitalId}`));
  return true;
}

/** The desk answered: go back to listening for the next pre-alert. */
export function afterAnswerInReception() {
  if (!inReception()) return;
  setTimeout(
    () =>
      queue(async () => {
        await signInAs('command');
        await catchUp();
      }),
    BACK_TO_LISTENING_MS,
  );
}
