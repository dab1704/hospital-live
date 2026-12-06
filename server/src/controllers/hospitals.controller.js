/**
 * Hospital endpoints. Each handler: validate input → change data through
 * the repository → broadcast the change → reply with the updated record.
 */
import { BED_TYPES, SPECIALTIES, findArea, findPatientType } from '../../../client/src/shared/constants.js';
import { rankHospitals } from '../../../client/src/shared/ranking.js';
import { hospitalRepository } from '../repositories/hospital.repository.js';
import { broadcast } from '../realtime.js';
import { HttpError } from '../middleware/error-handler.js';

const SOURCES = ['HMS feed', 'Desk', 'Telegram', 'Manual'];

async function findOr404(id) {
  const hospital = await hospitalRepository.findById(id);
  if (!hospital) throw new HttpError(404, `Hospital ${id} not found`);
  return hospital;
}

export async function listHospitals(req, res) {
  res.json(await hospitalRepository.findAll());
}

export async function getHospital(req, res) {
  res.json(await findOr404(req.params.id));
}

/** GET /api/hospitals/ranking?patient=stroke&area=wf&night=false */
export async function rankForPatient(req, res) {
  const patient = findPatientType(req.query.patient);
  const pickup = findArea(req.query.area);
  if (!patient) throw new HttpError(400, 'Unknown patient type');
  if (!pickup) throw new HttpError(400, 'Unknown pickup area');

  const { eligible, excluded } = rankHospitals({
    hospitals: await hospitalRepository.findAll(),
    patient,
    pickup,
    night: req.query.night === 'true',
  });
  const summary = ({ hospital, reason, minutes, km, freeBeds, match }) => ({
    id: hospital.id,
    name: hospital.name,
    reason,
    minutes,
    km: Number(km.toFixed(1)),
    freeBeds,
    match,
  });
  res.json({ eligible: eligible.map(summary), excluded: excluded.map(summary) });
}

/** PATCH /api/hospitals/:id/beds  body: { free: { icu: 2, ... }, source: 'Desk' } */
export async function updateBeds(req, res) {
  const hospital = await findOr404(req.params.id);
  const { free = {}, source = 'Desk' } = req.body;
  if (!SOURCES.includes(source)) throw new HttpError(400, `source must be one of: ${SOURCES.join(', ')}`);

  const nextFree = { ...hospital.free };
  for (const [bed, count] of Object.entries(free)) {
    if (!(bed in BED_TYPES)) throw new HttpError(400, `Unknown bed type: ${bed}`);
    if (!Number.isInteger(count) || count < 0 || count > hospital.total[bed]) {
      throw new HttpError(400, `${BED_TYPES[bed]} must be a whole number from 0 to ${hospital.total[bed]}`);
    }
    nextFree[bed] = count;
  }

  const updated = await hospitalRepository.update(hospital.id, { free: nextFree, source });
  broadcast('hospital:updated', updated);
  res.json(updated);
}

/** POST /api/hospitals/:id/confirm  "nothing changed": refresh the timestamp */
export async function confirmCounts(req, res) {
  const hospital = await findOr404(req.params.id);
  const updated = await hospitalRepository.update(hospital.id, { source: req.body.source || hospital.source });
  broadcast('hospital:updated', updated);
  res.json(updated);
}

/** PATCH /api/hospitals/:id/diverting  body: { diverting: ['stroke'] } */
export async function updateDiverting(req, res) {
  const hospital = await findOr404(req.params.id);
  const { diverting } = req.body;
  if (!Array.isArray(diverting) || diverting.some((s) => !(s in SPECIALTIES) || !hospital.specialties.includes(s))) {
    throw new HttpError(400, 'diverting must list specialties this hospital offers');
  }
  const updated = await hospitalRepository.update(hospital.id, { diverting: [...new Set(diverting)] });
  broadcast('hospital:updated', updated);
  res.json(updated);
}
