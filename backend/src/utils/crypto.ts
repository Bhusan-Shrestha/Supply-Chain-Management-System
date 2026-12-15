import { createHash, randomUUID } from 'node:crypto';
import argon2 from 'argon2';

/** Hash a password using Argon2id (primary hasher, per requirements spec). */
export async function hashPassword(password: string): Promise<string> {
  // OWASP's recommended minimum. The library default (64 MiB) takes seconds on a small free server.
  // Older hashes carry their own settings and still verify.
  return argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

/** Verify a password against an Argon2id hash. */
export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return argon2.verify(hash, password);
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function uuid(): string {
  return randomUUID();
}
