/** npm run db:reset  Drops every HospitalLive table and reloads the sample data. */
import { config } from '../src/config.js';
import { prepareDatabase } from '../src/repositories/mysql/setup.js';

await prepareDatabase(config, { reset: true });
console.log(`Database "${config.db.database}" reset to the sample hospitals and demo accounts.`);
