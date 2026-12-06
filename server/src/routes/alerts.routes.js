/** URL → handler map for /api/alerts, with who may call each one. */
import { Router } from 'express';
import { asyncRoute } from '../middleware/error-handler.js';
import { requireRole, ROLES } from '../auth/roles.js';
import * as alerts from '../controllers/alerts.controller.js';

export const alertRoutes = Router();

alertRoutes.get('/', requireRole(...ROLES), asyncRoute(alerts.listAlerts));
alertRoutes.post('/', requireRole('crew'), asyncRoute(alerts.createAlert));
alertRoutes.patch('/:id', requireRole('desk'), asyncRoute(alerts.answerAlert));
alertRoutes.post('/:id/seen', requireRole('desk'), asyncRoute(alerts.markSeen));
alertRoutes.post('/:id/:action', requireRole('crew'), asyncRoute(alerts.crewAction));
