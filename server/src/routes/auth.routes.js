/** URL → handler map for /api/auth */
import { Router } from 'express';
import { asyncRoute } from '../middleware/error-handler.js';
import { requireRole, ROLES } from '../auth/roles.js';
import * as auth from '../controllers/auth.controller.js';

export const authRoutes = Router();

authRoutes.post('/login', asyncRoute(auth.login));
authRoutes.get('/me', requireRole(...ROLES), auth.me);
