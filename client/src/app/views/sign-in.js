/**
 * Live mode only: the "Sign in" button and dialog. The quick buttons fill in
 * a demo account; the server decides what each account may do.
 */
import { currentUser, logIn, logOut, whenLoginNeeded } from '../services/api.js';
import { state, notifyChange } from '../state.js';
import { $, $$ } from '../utils/dom.js';

const ROLE_NAMES = { crew: 'Crew', desk: 'Desk', command: 'Command' };

/**
 * Demo shortcut: app.html?login=desk-man signs straight in to that demo
 * account. The demo password is printed on the sign-in screen anyway; real
 * accounts would never work like this.
 */
const DEMO_PASSWORD = 'hospitallive';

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
  signInFromLink(onSignedIn);
}

async function signInFromLink(onSignedIn) {
  const params = new URLSearchParams(location.search);
  const username = params.get('login');
  if (!username) return;
  history.replaceState(null, '', location.pathname + location.hash); // don't sign in again on reload
  if (currentUser()?.username === username) return;
  const result = await logIn(username, DEMO_PASSWORD);
  if (!result?.data) return open(result?.error);
  renderButton();
  location.hash = result.data.user.role;
  onSignedIn();
  notifyChange();
}
