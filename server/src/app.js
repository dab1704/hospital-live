/** The Express application: middleware, API routes and the static browser app. */
import express from 'express';
import { config } from './config.js';
import { lanUrls } from './network.js';
import { readUser } from './auth/roles.js';
import { authRoutes } from './routes/auth.routes.js';
import { hospitalRoutes } from './routes/hospitals.routes.js';
import { alertRoutes } from './routes/alerts.routes.js';
import { errorHandler, notFound } from './middleware/error-handler.js';

/** `storage` is shown by /api/info so the app can say whether data is saved in MySQL. */
export function createApp({ storage = config.db.driver } = {}) {
  const app = express();
  app.use(express.json());
  app.use('/api', readUser);

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/api/info', (req, res) => res.json({ lanUrls: lanUrls(config.port), storage, sampleData: true }));
  app.use('/api/auth', authRoutes);
  app.use('/api/hospitals', hospitalRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api', notFound);

  app.use(express.static(config.clientDir));
  app.use(errorHandler);
  return app;
}
