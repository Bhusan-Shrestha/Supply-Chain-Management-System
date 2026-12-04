// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { createClient, type RedisClientType } from 'redis';
import { logger } from '../utils/logger.js';

let client: RedisClientType | null = null;

export async function getRedis(): Promise<RedisClientType> {
  if (client) return client;

  const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
  client = createClient({ url });
  client.on('error', (err) => logger.error({ event: 'redis_client_error', error: String(err) }, 'Redis client error'));
  await client.connect();
  return client;
}

export async function closeRedis(): Promise<void> {
  if (client) {
    await client.quit();
    client = null;
  }
}

