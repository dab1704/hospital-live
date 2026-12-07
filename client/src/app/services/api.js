/**
 * Talks to the Node server when it is running (live mode). When the page is
 * opened without the server, every call quietly does nothing and the app
 * runs on its own sample data (demo mode).
 *
 * Live mode needs a login: the server only lets a crew send pre-alerts, only
 * a hospital's desk answer them, and so on (server/src/auth/roles.js).
 * The token from /api/auth/login is kept for this browser tab and sent with
 * every request.
 *
 * Every call resolves to one of:
 *   { data }              success
 *   { error, status }     the server said no (409 = someone else got there first)
 *   null                  demo mode, or the server is unreachable
 */
let online = false;
let socket = null;
let liveHandlers = {};
let onAuthProblem = () => {};
let rehearsal = false; // the guided demo runs locally even when the server is up

/**
 * Demo shortcut: app.html?login=desk-man signs straight in to that demo
 * account. The demo password is printed on the sign-in screen anyway; real
 * accounts would never work like this.
 */
export const DEMO_PASSWORD = 'hospitallive';

const TOKEN_KEY = 'hospitallive.session';
let session = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null'); // { token, user }

/** A random id for this browser tab, so we can ignore our own broadcasts. */
export const CLIENT_ID = Math.random().toString(36).slice(2, 10);

export const isOnline = () => online && !rehearsal;
export const setRehearsal = (on) => (rehearsal = on);
export const currentUser = () => session?.user ?? null;

/** Called with a message when the server wants a (different) login. */
export const whenLoginNeeded = (handler) => (onAuthProblem = handler);

/**
 * Try the server once. Returns hospitals from the server, or null in demo mode.
 * @param handlers.onHospitalUpdated(hospital)
 * @param handlers.onAlertCreated(alert)    a crew sent a pre-alert to this desk
 * @param handlers.onAlertAnswered(alert)   a desk answered this crew's pre-alert
 * @param handlers.onAlertSeen(alert)       the desk opened this crew's pre-alert
 */
export async function connect(handlers = {}) {
  try {
    const response = await fetch('/api/hospitals', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const hospitals = await response.json();
    online = true;
    liveHandlers = handlers;
    if (session && !(await request('GET', '/api/auth/me'))?.data && !(await renewDemoLogin())) saveSession(null);
    openSocket();
    return hospitals;
  } catch {
    online = false;
    return null;
  }
}

/** The Socket.io client is served by our server; load it once, then (re)connect with the current login. */
function openSocket() {
  if (!window.io) {
    const script = document.createElement('script');
    script.src = '/socket.io/socket.io.js';
    script.onload = openSocket;
    document.head.appendChild(script);
    return;
  }
  socket?.disconnect();
  socket = window.io({ auth: { token: session?.token } });
  socket.on('session:expired', renewDemoLogin); // reopens the socket with a fresh token
  const live = (handler) => (data) => !rehearsal && handler(data);
  socket.on(
    'hospital:updated',
    live((hospital) => liveHandlers.onHospitalUpdated?.(hospital)),
  );
  socket.on(
    'alert:created',
    live((alert) => alert.clientId !== CLIENT_ID && liveHandlers.onAlertCreated?.(alert)),
  );
  socket.on(
    'alert:answered',
    live((alert) => liveHandlers.onAlertAnswered?.(alert)),
  );
  socket.on(
    'alert:seen',
    live((alert) => liveHandlers.onAlertSeen?.(alert)),
  );
}

function saveSession(next) {
  session = next;
  if (next) sessionStorage.setItem(TOKEN_KEY, JSON.stringify(next));
  else sessionStorage.removeItem(TOKEN_KEY);
}

/**
 * The server signs logins with a secret that changes when it restarts (unless
 * JWT_SECRET is set), so a phone left open across a restart holds a dead token.
 * Demo accounts all share DEMO_PASSWORD, so sign the same account in again
 * quietly instead of interrupting the demo with a login box.
 */
async function renewDemoLogin() {
  const username = session?.user?.username;
  if (!username) return false;
  saveSession(null);
  const result = await logIn(username, DEMO_PASSWORD);
  return Boolean(result?.data);
}

async function request(method, path, body, { retried = false } = {}) {
  if (!isOnline() && path !== '/api/auth/login') return null;
  const headers = { 'Content-Type': 'application/json' };
  if (session) headers.Authorization = `Bearer ${session.token}`;
  try {
    const response = await fetch(path, { method, headers, body: body && JSON.stringify(body) });
    const json = await response.json().catch(() => ({}));
    if (response.ok) return { data: json };
    const tokenDead = response.status === 401 && session && path !== '/api/auth/me';
    if (tokenDead && !retried && (await renewDemoLogin())) return request(method, path, body, { retried: true });
    if ((response.status === 401 || response.status === 403) && path !== '/api/auth/me') onAuthProblem(json.error);
    return { error: json.error || `Server error ${response.status}`, status: response.status };
  } catch {
    return null;
  }
}

export async function logIn(username, password) {
  const result = await request('POST', '/api/auth/login', { username, password });
  if (result?.data) {
    saveSession(result.data);
    openSocket(); // rejoin the right rooms for this role
  }
  return result;
}

export function logOut() {
  saveSession(null);
  openSocket();
}

export const api = {
  serverInfo: () => request('GET', '/api/info'),
  hospitals: () => request('GET', '/api/hospitals'),
  alerts: () => request('GET', '/api/alerts'),
  updateBeds: (hospitalId, free, source) => request('PATCH', `/api/hospitals/${hospitalId}/beds`, { free, source }),
  confirmCounts: (hospitalId, source) => request('POST', `/api/hospitals/${hospitalId}/confirm`, { source }),
  setDiverting: (hospitalId, diverting) => request('PATCH', `/api/hospitals/${hospitalId}/diverting`, { diverting }),
  createAlert: (alert) => request('POST', '/api/alerts', { ...alert, clientId: CLIENT_ID }),
  markSeen: (alertId) => request('POST', `/api/alerts/${alertId}/seen`, {}),
  answerAlert: (alertId, accepted, reason) => request('PATCH', `/api/alerts/${alertId}`, { accepted, reason }),
  /** action: 'cancel' | 'arrived' | 'bed-missing' */
  closeAlert: (alertId, action) => request('POST', `/api/alerts/${alertId}/${action}`, {}),
};
