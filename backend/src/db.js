
import dotenv from 'dotenv';

dotenv.config({
  path: new URL('../../.env', import.meta.url)
});

import pg from 'pg';

const { Pool } = pg;

// All credentials come from environment variables.
const pool = new Pool({
  host: process.env.DB_HOST || 'db',
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  // Handles errors on idle clients so the process doesn't crash.
  console.error('[db] Unexpected error on idle client', err);
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Connects to Postgres with exponential backoff.
 */
export async function connectWithRetry({
  retries = 10,
  initialDelayMs = 1000,
  maxDelayMs = 15000,
  connect = () => pool.connect(),
} = {}) {
  let attempt = 0;
  let delay = initialDelayMs;

  while (attempt < retries) {
    try {
      const client = await connect();
      client.release();

      console.log(`[db] Connected to Postgres (attempt ${attempt + 1})`);
      return;
    } catch (error) {
      attempt++;

      if (attempt >= retries) {
        throw new Error(
          `[db] Could not connect to Postgres after ${retries} attempts`,
          { cause: error }
        );
      }

      console.error(
        `[db] Connection attempt ${attempt} failed. Retrying in ${delay}ms...`
      );

      await sleep(delay);
      delay = Math.min(delay * 2, maxDelayMs);
    }
  }
}

/**
 * Creates the tasks table if it does not already exist.
 */
export async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  console.log('[db] Schema verified/created');
}

/**
 * Checks whether the database is reachable.
 */
export async function checkDbHealth() {
  await pool.query('SELECT 1');
}

export default pool;
