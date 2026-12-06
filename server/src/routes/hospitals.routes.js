/** URL → handler map for /api/hospitals, with who may call each one. Reading is public. */
import { Router } from 'express';
import { asyncRoute } from '../middleware/error-handler.js';
import { requireRole } from '../auth/roles.js';
import * as hospitals from '../controllers/hospitals.controller.js';

export const hospitalRoutes = Router();
const staff = requireRole('desk', 'command');

hospitalRoutes.get('/', asyncRoute(hospitals.listHospitals));
hospitalRoutes.get('/ranking', asyncRoute(hospitals.rankForPatient));
hospitalRoutes.get('/:id', asyncRoute(hospitals.getHospital));
hospitalRoutes.patch('/:id/beds', staff, asyncRoute(hospitals.updateBeds));
hospitalRoutes.post('/:id/confirm', staff, asyncRoute(hospitals.confirmCounts));
hospitalRoutes.patch('/:id/diverting', staff, asyncRoute(hospitals.updateDiverting));
