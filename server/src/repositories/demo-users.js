/**
 * Demo login accounts, created when the database is empty. Prototype only:
 * every account shares DEMO_PASSWORD (default "hospitallive").
 */
import { SEED_HOSPITALS } from '../../../client/src/shared/seed-hospitals.js';

export const demoUsers = () => [
  { username: 'crew', name: 'Ambulance KA-53-G-1087', role: 'crew', unit: 'KA-53-G-1087' },
  { username: 'crew2', name: 'Ambulance KA-01-G-1080', role: 'crew', unit: 'KA-01-G-1080' },
  { username: 'command', name: 'City command room', role: 'command' },
  ...SEED_HOSPITALS.map((hospital) => ({
    username: `desk-${hospital.id}`,
    name: `${hospital.name} desk`,
    role: 'desk',
    hospitalId: hospital.id,
  })),
];
