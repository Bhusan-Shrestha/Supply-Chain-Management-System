import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { verifyGoogleCredential } from './google.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] })));
afterAll(() => { vi.unstubAllGlobals(); });

const claims = { email: 'A@Example.com', email_verified: true, name: 'A', aud: 'my-client', iss: 'https://accounts.google.com' };
const sign = (over: object = {}, key = privateKey) => jwt.sign({ ...claims, ...over }, key, { algorithm: 'RS256', keyid: 'k1', expiresIn: '5m' });

describe('verifyGoogleCredential', () => {
  it('returns the proven email', async () => {
    await expect(verifyGoogleCredential(sign(), 'my-client')).resolves.toEqual({ email: 'a@example.com', name: 'A' });
  });

  it('refuses another app, issuer, unverified email, wrong key, expiry and HS256', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    const bad = [
      sign({ aud: 'other-app' }), sign({ iss: 'https://evil.example' }), sign({ email_verified: false }),
      sign({}, other), jwt.sign({ ...claims, exp: 1 }, privateKey, { algorithm: 'RS256', keyid: 'k1' }),
      jwt.sign(claims, 'secret', { keyid: 'k1' }), 'junk',
    ];
    for (const token of bad) {
      await expect(verifyGoogleCredential(token, 'my-client')).rejects.toMatchObject({ code: 'invalid_google_token' });
    }
  });
});
