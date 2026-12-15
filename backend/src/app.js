
import express from 'express';
import cors from 'cors';
import tasksRouter from './routes/tasks.js';
import { checkDbHealth } from './db.js';

export function createApp(healthCheck = checkDbHealth) {
  const app = express();

  // Prevent Express version disclosure.
  app.disable('x-powered-by');

  app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:8080'
  }));

  app.use(express.json());

  // Request logger
  app.use((req, res, next) => {
    const safeMethod = String(req.method).replace(/[\r\n]/g, '');
    const safePath = String(req.path).replace(/[\r\n]/g, '');

    console.log(
      `${new Date().toISOString()} ${safeMethod} ${safePath}`
    );

    next();
  });

  // Health check
  app.get('/health', async (req, res) => {
    try {
      await healthCheck();
      res.status(200).json({ status: 'ok', db: 'connected' });
    } catch {
      res.status(503).json({
        status: 'unhealthy',
        db: 'unreachable',
        error: 'Database unavailable'
      });
    }
  });

  // Task routes
  app.use('/api/tasks', tasksRouter);

  // 404 fallback
  app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Central error handler
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[server] Unhandled error');
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

const app = createApp();

export default app;
