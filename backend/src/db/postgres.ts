// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { Pool } from 'pg';
import { logger } from '../utils/logger.js';

const connectionString =
  process.env.DATABASE_URL ||
  `postgresql://${process.env.PGUSER ?? 'postgres'}:${process.env.PGPASSWORD ?? 'postgres'}@${process.env.PGHOST ?? 'localhost'}:${process.env.PGPORT ?? 5432}/${process.env.PGDATABASE ?? 'scms'}`;

export const pool = new Pool({
  connectionString,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 30000, // a sleeping Neon database and a far-away client need more than 5s
});

pool.on('error', (err) => {
  logger.error({ event: 'postgres.idle_client_error', error: String(err) }, 'Unexpected PostgreSQL idle client error');
});

export async function query(text: string, params?: unknown[]): Promise<any[]> {
  const result = await pool.query(text, params);
  return result.rows;
}

