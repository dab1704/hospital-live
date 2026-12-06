/**
 * Talks to the Node server when it is running (live mode). When the page is
 * opened without the server, every call quietly does nothing and the app
 * runs on its own sample data (demo mode).
 *
 * In live mode, every open screen (a laptop at the hospital desk, a phone in
 * the ambulance) receives changes over Socket.io the moment they happen.
 */
let online = false;

/** A random id for this browser tab, so we can ignore our own broadcasts. */
export const CLIENT_ID = Math.random().toString(36).slice(2, 10);

export const isOnline = () => online;

/**
 * Try the server once. Returns hospitals from the server, or null in demo mode.
 * @param handlers.onHospitalUpdated(hospital)
 * @param handlers.onAlertCreated(alert)    a crew somewhere sent a pre-alert
 * @param handlers.onAlertAnswered(alert)   a desk somewhere accepted or declined
 */
export async function connect(handlers = {}) {
  try {
    const response = await fetch('/api/hospitals', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const hospitals = await response.json();
    online = true;
    listenForLiveUpdates(handlers);
    return hospitals;
  } catch {
    online = false;
    return null;
  }
}

function listenForLiveUpdates({ onHospitalUpdated, onAlertCreated, onAlertAnswered }) {
  // The server serves the Socket.io client at this path.
  const script = document.createElement('script');
  script.src = '/socket.io/socket.io.js';
  script.onload = () => {
    const socket = window.io();
    socket.on('hospital:updated', (hospital) => onHospitalUpdated?.(hospital));
    socket.on('alert:created', (alert) => alert.clientId !== CLIENT_ID && onAlertCreated?.(alert));
    socket.on('alert:answered', (alert) => onAlertAnswered?.(alert));
  };
  document.head.appendChild(script);
}

async function request(method, path, body) {
  if (!online) return null;
  try {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return response.ok ? response.json() : null;
  } catch {
    return null;
  }
}

export const api = {
  serverInfo: () => request('GET', '/api/info'),
  updateBeds: (hospitalId, free, source) => request('PATCH', `/api/hospitals/${hospitalId}/beds`, { free, source }),
  confirmCounts: (hospitalId, source) => request('POST', `/api/hospitals/${hospitalId}/confirm`, { source }),
  setDiverting: (hospitalId, diverting) => request('PATCH', `/api/hospitals/${hospitalId}/diverting`, { diverting }),
  createAlert: (alert) => request('POST', '/api/alerts', { ...alert, clientId: CLIENT_ID }),
  answerAlert: (alertId, accepted, reason) => request('PATCH', `/api/alerts/${alertId}`, { accepted, reason }),
};
