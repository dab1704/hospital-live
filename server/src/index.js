/**
 * Starts the server:
 *   HTTP (Express)   REST API at /api and the browser app at /
 *   WebSocket        Socket.io pushes bed changes to every open screen
 */
import http from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { config } from './config.js';
import { attachRealtime } from './realtime.js';

const app = createApp();
const server = http.createServer(app);
attachRealtime(new Server(server));

server.listen(config.port, () => {
  console.log(`HospitalLive running at http://localhost:${config.port}`);
});
