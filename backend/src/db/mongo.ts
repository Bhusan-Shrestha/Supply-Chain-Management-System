// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call no-restricted-properties

import { MongoClient, type Db } from 'mongodb';
import { logger } from '../utils/logger.js';

let client: MongoClient | null = null;
let db: Db | null = null;
let reconnecting = false;

const MAX_RETRIES = 5; // about 3 minutes, so a deploy fails with a reason instead of hanging
const BASE_DELAY_MS = 1000;

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function connectWithRetry(url: string, attempt = 1): Promise<MongoClient> {
  const client = new MongoClient(url);
  try {
    await client.connect();
    return client;
  } catch (err) {
    logger.warn(
      { event: 'mongo.connect_failed', attempt, of: MAX_RETRIES, error: String(err) },
      'Cannot reach MongoDB. On Atlas, check Network Access allows 0.0.0.0/0',
    );
    if (attempt >= MAX_RETRIES) {
      throw err;
    }
    const delay = BASE_DELAY_MS * Math.pow(2, attempt - 1);
    await sleep(delay);
    return connectWithRetry(url, attempt + 1);
  }
}

export async function connectMongo(): Promise<Db> {
  const url = process.env.MONGODB_URL ?? 'mongodb://localhost:27017/scms';
  if (client && db) return db;

  if (reconnecting) {
    // Wait for an in-flight reconnection to finish.
    for (let i = 0; i < 50; i++) {
      if (!reconnecting && client && db) return db;
      await sleep(100);
    }
    if (client && db) return db;
    throw new Error('MongoDB reconnection timed out');
  }

  reconnecting = true;
  try {
    client = await connectWithRetry(url);
    db = client.db();
    // The bell reads the newest notifications of one organization on every page load.
    void Promise.all([
      db.collection('notifications').createIndex({ organizationId: 1, createdAt: -1 }),
      db.collection('notifications').createIndex({ userId: 1, createdAt: -1 }),
      // Old notifications delete themselves after 90 days, so nothing has to run a cleanup job.
      db.collection('notifications').createIndex({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 }),
      db.collection('ai_chats').createIndex({ userId: 1, createdAt: -1 }),
      db.collection('ai_chats').createIndex({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 }),
      db.collection('order_events').createIndex({ orderId: 1, timestamp: -1 }),
      // Chat: one thread between two people, unread counts, and whether a product was shared with someone.
      db.collection('messages').createIndex({ senderId: 1, recipientId: 1, createdAt: -1 }),
      db.collection('messages').createIndex({ recipientId: 1, createdAt: -1 }),
      db.collection('messages').createIndex({ productId: 1 }),
    ]).catch(() => undefined);

    client.on('close', () => {
      db = null;
      // Attempt reconnection in the background.
      void (async () => {
        reconnecting = true;
        try {
          client = await connectWithRetry(url);
          db = client.db();
        } catch {
          // Will be retried on next getMongo() call.
        } finally {
          reconnecting = false;
        }
      })();
    });

    return db;
  } finally {
    reconnecting = false;
  }
}

export function getMongo(): Db {
  if (!db) throw new Error('MongoDB not connected. Call connectMongo() first.');
  return db;
}
