import { createClient } from 'redis';
import type { Store } from 'express-rate-limit';
import { config } from '../config/index.js';
import { logger } from './logger.js';

const warn = (err: unknown) => logger.warn({ event: 'redis.error', error: String(err) }, 'Redis unavailable');

// Without the offline queue a Redis outage fails at once, and the limiter lets the request through.
const client = config.REDIS_URL ? createClient({ url: config.REDIS_URL, disableOfflineQueue: true }) : null;
client?.on('error', warn);
client?.connect().catch(warn);

/** Keeps a limiter's counters in Redis so they survive restarts. Undefined = count in memory. */
export function rateLimitStore(prefix: string): Store | undefined {
  if (!client) return undefined;
  let windowMs = 60_000;
  return {
    prefix,
    init: (options) => { windowMs = options.windowMs; },
    async increment(key) {
      const k = prefix + key;
      const [hits, , ttl] = await client.multi().incr(k).pExpire(k, windowMs, 'NX').pTTL(k).exec();
      return { totalHits: Number(hits), resetTime: new Date(Date.now() + Number(ttl)) };
    },
    async decrement(key) { await client.decr(prefix + key); },
    async resetKey(key) { await client.del(prefix + key); },
  };
}
