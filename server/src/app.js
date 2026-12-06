/** The Express application: middleware, API routes and the static browser app. */
import express from 'express';
import { config } from './config.js';
import { lanUrls } from './network.js';
import { hospitalRoutes } from './routes/hospitals.routes.js';
import { alertRoutes } from './routes/alerts.routes.js';
import { errorHandler, notFound } from './middleware/error-handler.js';

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/api/info', (req, res) => res.json({ lanUrls: lanUrls(config.port) }));
  app.use('/api/hospitals', hospitalRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api', notFound);

  app.use(express.static(config.clientDir));
  app.use(errorHandler);
  return app;
}
