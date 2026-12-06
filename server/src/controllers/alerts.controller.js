/**
 * Pre-alert endpoints. Sending a pre-alert holds one bed for 15 minutes:
 * the bed leaves the hospital's free count at once, so no other ambulance
 * can be sent to it. The desk accepts or declines; a decline, a cancel or
 * an expired hold puts the bed back.
 */
import { BED_HOLD_MS, BED_TYPES, findPatientType } from '../../../client/src/shared/constants.js';
import * as repo from '../repositories/index.js';
import { assertManagesHospital } from '../auth/roles.js';
import { announceAlert, broadcast } from '../realtime.js';
import { HttpError } from '../middleware/error-handler.js';

/** What a crew may do to its own alert, and what happens to the held bed. */
const CREW_ACTIONS = {
  cancel: { from: ['pending', 'accepted'], to: 'cancelled', releaseBed: true },
  arrived: { from: ['accepted'], to: 'used' }, // the patient is now in the bed
  'bed-missing': { from: ['accepted'], to: 'missing', trustPenalty: 0.1, reason: 'Crew found no bed on arrival' },
};

async function findOr404(id) {
  const alert = await repo.alerts.findById(id);
  if (!alert) throw new HttpError(404, 'Alert not found');
  return alert;
}

/** Send the result of a change to the right screens. */
function publish({ alert, hospital }) {
  broadcast('hospital:updated', hospital);
  announceAlert(alert.status === 'pending' ? 'alert:created' : 'alert:answered', alert);
}

/** GET /api/alerts  desks see their hospital's alerts, crews their own, command everything. */
export async function listAlerts(req, res) {
  const { role, hospitalId, unit } = req.user;
  const filter = role === 'desk' ? { hospitalId } : role === 'crew' ? { unit } : {};
  res.json(await repo.alerts.findRecent(filter));
}

/**
 * POST /api/alerts  (crew)
 * body: { hospitalId, patient: 'stroke', pickup?: 'wf', etaMinutes?: 12, clientId?: 'abc' }
 * The ambulance number comes from the crew's login, not the body.
 */
export async function createAlert(req, res) {
  const { hospitalId, patient: patientKey, pickup = null, etaMinutes = null, clientId = null } = req.body;
  const patient = findPatientType(patientKey);
  const hospital = await repo.hospitals.findById(hospitalId);
  if (!hospital) throw new HttpError(400, 'hospitalId does not match a hospital');
  if (!patient) throw new HttpError(400, 'Unknown patient type');
  if (etaMinutes !== null && !(Number.isFinite(etaMinutes) && etaMinutes >= 0)) {
    throw new HttpError(400, 'etaMinutes must be a positive number');
  }

  const held = await repo.alerts.holdBed({
    hospitalId,
    bed: patient.bed,
    patient: patient.key,
    unit: req.user.unit,
    pickup,
    etaMinutes,
    clientId,
    holdUntil: Date.now() + BED_HOLD_MS,
  });
  if (!held) {
    throw new HttpError(
      409,
      `No ${BED_TYPES[patient.bed]} bed left at ${hospital.name}. Another ambulance may have just taken it.`,
    );
  }
  publish(held);
  res.status(201).json(held.alert);
}

/** PATCH /api/alerts/:id  (desk of that hospital)  body: { accepted: true } or { accepted: false, reason } */
export async function answerAlert(req, res) {
  const alert = await findOr404(req.params.id);
  if (req.user.role !== 'desk') throw new HttpError(403, 'Only the hospital desk can accept or decline');
  assertManagesHospital(req.user, alert.hospitalId);
  if (typeof req.body.accepted !== 'boolean') throw new HttpError(400, 'accepted must be true or false');

  const rule = req.body.accepted
    ? { from: ['pending'], to: 'accepted' }
    : { from: ['pending'], to: 'declined', releaseBed: true, reason: req.body.reason || 'Declined by the desk' };
  const result = await repo.alerts.transition(alert.id, rule);
  if (!result) throw new HttpError(409, `Alert already ${(await repo.alerts.findById(alert.id)).status}`);
  publish(result);
  res.json(result.alert);
}

/** POST /api/alerts/:id/seen  (desk of that hospital)  tells the ambulance its alert is on the desk's screen */
export async function markSeen(req, res) {
  const alert = await findOr404(req.params.id);
  assertManagesHospital(req.user, alert.hospitalId);
  const seen = { ...alert, seenAt: Date.now() };
  announceAlert('alert:seen', seen);
  res.json(seen);
}

/** POST /api/alerts/:id/:action  (the crew that sent it)  action: cancel | arrived | bed-missing */
export async function crewAction(req, res) {
  const rule = CREW_ACTIONS[req.params.action];
  if (!rule) throw new HttpError(404, `Unknown action. Use one of: ${Object.keys(CREW_ACTIONS).join(', ')}`);
  const alert = await findOr404(req.params.id);
  if (alert.unit !== req.user.unit) throw new HttpError(403, 'This alert belongs to another ambulance');

  const result = await repo.alerts.transition(alert.id, { ...rule, reason: req.body?.reason ?? rule.reason });
  if (!result)
    throw new HttpError(409, `Can't ${req.params.action}: alert is ${(await repo.alerts.findById(alert.id)).status}`);
  publish(result);
  res.json(result.alert);
}
