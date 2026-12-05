
import 'dotenv/config';
import app from './app.js';
import { connectWithRetry, ensureSchema } from './db.js';

const PORT = process.env.PORT || 4000;

async function start() {
  try {
    console.log('[server] Waiting for database...');

    await connectWithRetry();
    await ensureSchema();

    const server = app.listen(PORT, () => {
      console.log(`[server] Backend listening on port ${PORT}`);
    });

    // Graceful shutdown
    const shutdown = (signal) => {
      console.log(`[server] Received ${signal}, shutting down gracefully...`);

      server.close(() => {
        console.log('[server] Closed out remaining connections');
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

  } catch (err) {
    const safeErrorMessage = String(err.message).replace(/[\r\n]/g, '');
    console.error('[server] Fatal startup error:', safeErrorMessage);
    process.exit(1);
  }
}

void start();
