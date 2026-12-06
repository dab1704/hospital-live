/** URL → handler map for /api/alerts */
import { Router } from 'express';
import { asyncRoute } from '../middleware/error-handler.js';
import * as alerts from '../controllers/alerts.controller.js';

export const alertRoutes = Router();

alertRoutes.get('/', asyncRoute(alerts.listAlerts));
alertRoutes.post('/', asyncRoute(alerts.createAlert));
alertRoutes.patch('/:id', asyncRoute(alerts.answerAlert));
