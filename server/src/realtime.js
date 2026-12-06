/**
 * Live updates over Socket.io. Controllers call these after a change and
 * the right browsers receive it instantly.
 *
 * Each screen sends its login token when it connects and joins "rooms":
 *   hospital:<id>   that hospital's desk
 *   unit:<plate>    that ambulance
 *   command         the city control room
 *
 * Events sent to browsers:
 *   hospital:updated   bed counts changed (public, goes to everyone)
 *   alert:created      a crew sent a pre-alert    → that hospital's desk + command
 *   alert:answered     an alert changed status    → that ambulance + that desk + command
 *   alert:seen         the desk opened the alert  → that ambulance + that desk + command
 */
import { readToken } from './auth/tokens.js';

let io = null;

export function attachRealtime(server) {
  io = server;
  io.on('connection', (socket) => {
    const user = readToken(socket.handshake.auth?.token);
    if (user?.role === 'desk') socket.join(`hospital:${user.hospitalId}`);
    if (user?.role === 'crew') socket.join(`unit:${user.unit}`);
    if (user?.role === 'command') socket.join('command');
  });
}

/** Send to every connected screen. */
export function broadcast(event, data) {
  io?.emit(event, data);
}

/** Send an alert only to the screens involved with it. */
export function announceAlert(event, alert) {
  if (!io) return;
  const rooms = [`hospital:${alert.hospitalId}`, 'command'];
  if (event !== 'alert:created') rooms.push(`unit:${alert.unit}`);
  io.to(rooms).emit(event, alert);
}
