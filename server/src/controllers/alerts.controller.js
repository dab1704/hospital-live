/**
 * Pre-alert endpoints. A pre-alert holds one bed for 15 minutes while the
 * ambulance drives; the hospital desk accepts or declines it.
 */
import { BED_HOLD_MS, findPatientType } from '../../../client/src/shared/constants.js';
import { alertRepository } from '../repositories/alert.repository.js';
import { hospitalRepository } from '../repositories/hospital.repository.js';
import { broadcast } from '../realtime.js';
import { HttpError } from '../middleware/error-handler.js';

export async function listAlerts(req, res) {
  res.json(await alertRepository.findRecent());
}

/** POST /api/alerts  body: { hospitalId, patient: 'stroke', unit: 'KA-53-G-1087' } */
export async function createAlert(req, res) {
  const { hospitalId, patient, unit } = req.body;
  const hospital = await hospitalRepository.findById(hospitalId);
  if (!hospital) throw new HttpError(400, 'hospitalId does not match a hospital');
  if (!findPatientType(patient)) throw new HttpError(400, 'Unknown patient type');
  if (!unit || typeof unit !== 'string') throw new HttpError(400, 'unit (ambulance number) is required');

  const alert = await alertRepository.create({ hospitalId, patient, unit, holdUntil: Date.now() + BED_HOLD_MS });
  broadcast('alert:created', alert);
  res.status(201).json(alert);
}

/** PATCH /api/alerts/:id  body: { accepted: true } or { accepted: false, reason: '...' } */
export async function answerAlert(req, res) {
  const alert = await alertRepository.findById(req.params.id);
  if (!alert) throw new HttpError(404, 'Alert not found');
  if (alert.status !== 'pending') throw new HttpError(409, `Alert already ${alert.status}`);
  if (typeof req.body.accepted !== 'boolean') throw new HttpError(400, 'accepted must be true or false');

  const updated = await alertRepository.update(alert.id, {
    status: req.body.accepted ? 'accepted' : 'declined',
    reason: req.body.reason ?? null,
    answeredAt: Date.now(),
  });
  broadcast('alert:answered', updated);
  res.json(updated);
}
