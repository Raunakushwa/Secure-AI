// config must be first: it loads .env before any other module reads process.env.
import { config } from './config';

import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import authRoutes from './routes/auth';
import scanRoutes from './routes/scan';
import mediaRoutes from './routes/media';
import healthRoutes from './routes/health';
import { closeBrowser } from './services/pdfReport';

const app = express();

app.use(
  cors({
    origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((o) => o.trim()),
    credentials: true,
  }) as unknown as express.RequestHandler
);
app.use(express.json({ limit: config.maxScanBytes }));

app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api', scanRoutes);
app.use('/api', mediaRoutes);

app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));

mongoose
  .connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 })
  .then(() => console.log('[db] MongoDB connected'))
  .catch((err) => console.error('[db] MongoDB connection error:', err.message));

const server = app.listen(config.port, () => {
  console.log(`[api] listening on http://localhost:${config.port} (${config.env})`);
});

async function shutdown(signal: string) {
  console.log(`\n[api] ${signal} received, shutting down`);
  server.close();
  await closeBrowser().catch(() => undefined);
  await mongoose.connection.close().catch(() => undefined);
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
