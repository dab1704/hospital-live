/**
 * Talks to the Node server when it is running (live mode). When the page is
 * opened without the server, every call quietly does nothing and the app
 * runs on its own sample data (demo mode).
 */
let online = false;
let socket = null;

export const isOnline = () => online;

/** Try the server once. Returns hospitals from the server, or null in demo mode. */
export async function connect({ onHospitalUpdated } = {}) {
  try {
    const response = await fetch('/api/hospitals', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const hospitals = await response.json();
    online = true;
    listenForLiveUpdates(onHospitalUpdated);
    return hospitals;
  } catch {
    online = false;
    return null;
  }
}

function listenForLiveUpdates(onHospitalUpdated) {
  // The server serves the Socket.io client at this path.
  const script = document.createElement('script');
  script.src = '/socket.io/socket.io.js';
  script.onload = () => {
    socket = window.io();
    socket.on('hospital:updated', (hospital) => onHospitalUpdated?.(hospital));
  };
  document.head.appendChild(script);
}

async function send(method, path, body) {
  if (!online) return null;
  try {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.ok ? response.json() : null;
  } catch {
    return null;
  }
}

export const api = {
  updateBeds: (hospitalId, free, source) => send('PATCH', `/api/hospitals/${hospitalId}/beds`, { free, source }),
  confirmCounts: (hospitalId, source) => send('POST', `/api/hospitals/${hospitalId}/confirm`, { source }),
  setDiverting: (hospitalId, diverting) => send('PATCH', `/api/hospitals/${hospitalId}/diverting`, { diverting }),
  createAlert: (alert) => send('POST', '/api/alerts', alert),
  answerAlert: (alertId, accepted, reason) => send('PATCH', `/api/alerts/${alertId}`, { accepted, reason }),
};
