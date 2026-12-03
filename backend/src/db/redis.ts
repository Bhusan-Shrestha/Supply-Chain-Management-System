import { createClient, type RedisClientType } from 'redis';

let client: RedisClientType | null = null;

export async function getRedis(): Promise<RedisClientType> {
  if (client) return client;

  const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
  client = createClient({ url });
  client.on('error', (err) => console.error('Redis client error', err));
  await client.connect();
  return client;
}

export async function closeRedis(): Promise<void> {
  if (client) {
    await client.quit();
    client = null;
  }
}
