/**
 * Live mode only: the "Sign in" button and dialog. The quick buttons fill in
 * a demo account; the server decides what each account may do.
 */
import { currentUser, logIn, logOut, whenLoginNeeded, DEMO_PASSWORD } from '../services/api.js';
import { startReception, stopReception } from '../services/reception.js';
import { state, notifyChange, onChange } from '../state.js';
import { $, $$ } from '../utils/dom.js';

const ROLE_NAMES = { crew: 'Crew', desk: 'Desk', command: 'Command' };

function renderButton() {
  const user = currentUser();
  $('#signInBtn').textContent = user ? `${ROLE_NAMES[user.role]}: ${user.name.replace(/ desk$/, '')}` : 'Sign in';
  $('#signOut').hidden = !user;
}

function open(message) {
  const dialog = $('#signInDialog');
  $('#signInError').textContent = message ?? '';
  if (!dialog.open) dialog.showModal();
}

/** @param onSignedIn  called after a login or logout, to reload data for the new role */
export function initSignIn({ onSignedIn }) {
  $('#signInBtn').hidden = false;
  $('#signInHospital').innerHTML = state.hospitals
    .map((hospital) => `<option value="${hospital.id}">${hospital.name}</option>`)
    .join('');

  for (const button of $$('#signInDialog [data-username]')) {
    button.addEventListener('click', () => {
      const name = button.dataset.username;
      $('#signInUser').value = name === 'desk' ? `desk-${$('#signInHospital').value}` : name;
      $('#signInPass').focus();
    });
  }
  $('#signInBtn').addEventListener('click', () => open());
  $('#signInClose').addEventListener('click', () => $('#signInDialog').close());
  $('#signOut').addEventListener('click', () => {
    stopReception();
    logOut();
    renderButton();
    onSignedIn();
    $('#signInDialog').close();
  });
  $('#signInForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const result = await logIn($('#signInUser').value.trim().toLowerCase(), $('#signInPass').value);
    if (!result?.data) {
      $('#signInError').textContent = result?.error ?? 'Server not reachable';
      return;
    }
    stopReception();
    renderButton();
    location.hash = result.data.user.role; // go to the screen for this role
    $('#signInDialog').close();
    onSignedIn();
    notifyChange();
  });

  // the server refused something: say why, offer a login, and undo what this screen guessed
  whenLoginNeeded((message) => {
    open(message);
    onSignedIn();
  });
  renderButton();
  onChange(renderButton); // reception switches logins on its own
  signInFromLink(onSignedIn);
}

async function signInFromLink(onSignedIn) {
  const params = new URLSearchParams(location.search);
  const username = params.get('login');
  if (!username) return;
  history.replaceState(null, '', location.pathname + location.hash); // don't sign in again on reload
  if (username === 'reception') return startReception(onSignedIn); // laptop receives any hospital's pre-alert
  stopReception();
  if (currentUser()?.username === username) return;
  const result = await logIn(username, DEMO_PASSWORD);
  if (!result?.data) return open(result?.error);
  renderButton();
  location.hash = result.data.user.role;
  onSignedIn();
  notifyChange();
}
