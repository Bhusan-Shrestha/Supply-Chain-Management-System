// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { Pool, type PoolClient } from 'pg';

const connectionString =
  process.env.DATABASE_URL ||
  `postgresql://${process.env.PGUSER ?? 'postgres'}:${process.env.PGPASSWORD ?? 'postgres'}@${process.env.PGHOST ?? 'localhost'}:${process.env.PGPORT ?? 5432}/${process.env.PGDATABASE ?? 'scms'}`;

export const pool = new Pool({
  connectionString,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL idle client error', err);
  process.exit(-1);
});

export async function query(text: string, params?: unknown[]): Promise<any[]> {
  const result = await pool.query(text, params);
  return result.rows;
}

export async function queryOne(text: string, params?: unknown[]): Promise<any | null> {
  const result = await pool.query(text, params);
  return result.rows[0] ?? null;
}

export async function getClient(): Promise<PoolClient> {
  return pool.connect();
}

export async function closePostgres(): Promise<void> {
  await pool.end();
}

