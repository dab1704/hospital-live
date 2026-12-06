/**
 * Live updates over Socket.io. Controllers call `broadcast(event, data)`
 * after a change; every connected browser receives it instantly.
 *
 * Events sent to browsers:
 *   hospital:updated   a hospital's beds, diverting list or timestamp changed
 *   alert:created      an ambulance sent a pre-alert
 *   alert:answered     a hospital accepted or declined a pre-alert
 */
let io = null;

export function attachRealtime(server) {
  io = server;
  io.on('connection', (socket) => {
    console.log(`screen connected (${socket.id})`);
  });
}

export function broadcast(event, data) {
  io?.emit(event, data);
}
