/**
 * The data layer. Controllers import { hospitals, alerts, users } from here
 * and never talk to storage directly. Two interchangeable implementations:
 *
 *   mysql/   the real database (DB_DRIVER=mysql)
 *   memory/  plain objects, for running with no database and for quick tests
 *
 * Both implement exactly the same functions:
 *
 *   hospitals.findAll() / findById(id)
 *   hospitals.update(id, { free?, source?, diverting? })   stamps updatedAt
 *
 *   alerts.findById(id) / findRecent({ hospitalId?, unit?, limit? })
 *   alerts.holdBed(fields)        ATOMIC: takes one free bed and creates a pending alert,
 *                                 or returns null if no bed is free
 *   alerts.transition(id, rule)   ATOMIC: moves an alert from one status to another,
 *                                 or returns null if it is no longer in `rule.from`
 *   alerts.expireOverdue(now)     releases every hold whose 15 minutes have passed
 *
 *   users.findByUsername(name) / create(user) / count()
 *
 * "Atomic" means two requests at the same moment can never both win:
 * see the comments in each implementation for how.
 */
import { config } from '../config.js';

export let hospitals = null;
export let alerts = null;
export let users = null;
let closeStorage = async () => {};

/** Open the configured storage. Call once at start-up (and in tests). */
export async function openRepositories({ driver = config.db.driver } = {}) {
  const module =
    driver === 'mysql'
      ? await import('./mysql/index.js')
      : driver === 'memory'
        ? await import('./memory/index.js')
        : null;
  if (!module) throw new Error(`Unknown DB_DRIVER "${driver}". Use "mysql" or "memory".`);
  const opened = await module.open(config);
  ({ hospitals, alerts, users } = opened);
  closeStorage = opened.close;
  return driver;
}

export const closeRepositories = () => closeStorage();
