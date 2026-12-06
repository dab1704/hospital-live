/** URL → handler map for /api/hospitals */
import { Router } from 'express';
import { asyncRoute } from '../middleware/error-handler.js';
import * as hospitals from '../controllers/hospitals.controller.js';

export const hospitalRoutes = Router();

hospitalRoutes.get('/', asyncRoute(hospitals.listHospitals));
hospitalRoutes.get('/ranking', asyncRoute(hospitals.rankForPatient));
hospitalRoutes.get('/:id', asyncRoute(hospitals.getHospital));
hospitalRoutes.patch('/:id/beds', asyncRoute(hospitals.updateBeds));
hospitalRoutes.post('/:id/confirm', asyncRoute(hospitals.confirmCounts));
hospitalRoutes.patch('/:id/diverting', asyncRoute(hospitals.updateDiverting));
