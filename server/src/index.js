/**
 * Starts the server:
 *   Database         MySQL (or memory) through src/repositories
 *   HTTP (Express)   REST API at /api and the browser app at /
 *   WebSocket        Socket.io pushes changes to every open screen
 *   Hold sweeper     gives back beds whose 15-minute hold ran out
 */
import http from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { config } from './config.js';
import { attachRealtime } from './realtime.js';
import { lanUrls } from './network.js';
import { openRepositories } from './repositories/index.js';
import { startHoldSweeper } from './services/hold-sweeper.js';

let storage;
try {
  storage = await openRepositories();
} catch (error) {
  console.error(`Could not open the ${config.db.driver} database: ${error.message}`);
  console.error('Check the MYSQL_* settings in server/.env, or set DB_DRIVER=memory to run without MySQL.');
  process.exit(1);
}
if (storage === 'memory')
  console.warn('Using in-memory storage: changes are lost on restart. Set DB_DRIVER=mysql to save them.');
else console.log(`Saving data in MySQL database "${config.db.database}" on ${config.db.host}`);

const server = http.createServer(createApp({ storage }));
attachRealtime(new Server(server));
startHoldSweeper(config.holdSweepMs);

server.listen(config.port, () => {
  console.log(`HospitalLive running at http://localhost:${config.port}`);
  for (const url of lanUrls(config.port)) console.log(`On your Wi-Fi (phones):  ${url}/app.html`);
});
