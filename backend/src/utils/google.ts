import { createPublicKey, type KeyObject, type webcrypto } from 'node:crypto';
import jwtLib from 'jsonwebtoken';

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let keys = new Map<string, KeyObject>();

async function googleKey(kid: string): Promise<KeyObject | undefined> {
  if (!keys.has(kid)) {
    const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`Google certificates: ${res.status}`);
    const body = await res.json() as { keys: (webcrypto.JsonWebKey & { kid: string })[] };
    keys = new Map(body.keys.map((jwk) => [jwk.kid, createPublicKey({ key: jwk, format: 'jwk' })]));
  }
  return keys.get(kid);
}

/** Check a Google Sign-In ID token and return the verified email and name it proves. */
export async function verifyGoogleCredential(credential: string, clientId: string): Promise<{ email: string; name: string }> {
  const invalid = () => Object.assign(new Error('Google sign-in could not be verified'), { statusCode: 401, isOperational: true, code: 'invalid_google_token' });
  const kid = jwtLib.decode(credential, { complete: true })?.header.kid;
  const key = kid ? await googleKey(kid) : undefined;
  if (!key) throw invalid();
  let claims: jwtLib.JwtPayload;
  try {
    claims = jwtLib.verify(credential, key, {
      algorithms: ['RS256'], audience: clientId, issuer: ['accounts.google.com', 'https://accounts.google.com'],
    }) as jwtLib.JwtPayload;
  } catch {
    throw invalid();
  }
  if (claims.email_verified !== true || typeof claims.email !== 'string') throw invalid();
  return { email: claims.email.toLowerCase(), name: String(claims.name ?? '') };
}
