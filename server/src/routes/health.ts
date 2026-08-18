import express from 'express';
import mongoose from 'mongoose';
import { pingMlService } from '../services/mlClient';
import { pingDeepfakeService } from '../services/deepfakeClient';

const router = express.Router();

/**
 * Real health, so the sidebar in the UI can stop claiming everything is ONLINE
 * when nothing is running (F-11).
 */
router.get('/health', async (_req, res) => {
  const mongoUp = mongoose.connection.readyState === 1;
  const [mlUp, deepfake] = await Promise.all([pingMlService(), pingDeepfakeService()]);
  const allUp = mongoUp && mlUp && deepfake.up;

  res.status(mongoUp ? 200 : 503).json({
    status: allUp ? 'ok' : 'degraded',
    services: {
      api: { up: true },
      database: { up: mongoUp, detail: mongoUp ? 'connected' : 'not connected' },
      mlService: { up: mlUp, detail: mlUp ? 'ready' : 'unreachable' },
      deepfakeService: { up: deepfake.up, detail: deepfake.detail },
    },
    uptimeSeconds: Math.round(process.uptime()),
  });
});

export default router;
