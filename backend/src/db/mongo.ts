// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { MongoClient, type Db } from 'mongodb';

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectMongo(): Promise<Db> {
  const url = process.env.MONGODB_URL ?? 'mongodb://localhost:27017/scms';
  if (client && db) return db;

  client = new MongoClient(url);
  await client.connect();
  db = client.db();
  return db;
}

export function getMongo(): Db {
  if (!db) throw new Error('MongoDB not connected. Call connectMongo() first.');
  return db;
}

export async function closeMongo(): Promise<void> {
  if (client) await client.close();
  client = null;
  db = null;
}

