/** Settings read from environment variables, with safe defaults for local development. */
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  port: Number(process.env.PORT) || 3000,
  /** The browser app the server hosts at http://localhost:PORT/ */
  clientDir: path.resolve(here, '../../client'),
};
