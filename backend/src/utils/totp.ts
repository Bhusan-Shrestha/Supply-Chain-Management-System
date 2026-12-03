import crypto from 'node:crypto';

/**
 * TOTP (Time-Based One-Time Password) utilities for two-factor authentication.
 * Implements RFC 6238.
 */

/** Generate a random base32 secret key for TOTP. */
export function generateSecret(): string {
  const bytes = crypto.randomBytes(20);
  return base32Encode(bytes);
}

/** Generate recovery codes (8 codes, 8 chars each). */
export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < count; i++) {
    let code = '';
    for (let j = 0; j < 8; j++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    codes.push(code);
  }
  return codes;
}

/** Generate the TOTP authenticator URL (otpauth://) for QR code scanning. */
export function getAuthUrl(secret: string, email: string, issuer = 'SCMS'): string {
  const encodedSecret = encodeURIComponent(secret);
  const encodedEmail = encodeURIComponent(email);
  const encodedIssuer = encodeURIComponent(issuer);
  return `otpauth://totp/${encodedIssuer}:${encodedEmail}?secret=${encodedSecret}&issuer=${encodedIssuer}&digits=6&period=30`;
}

/**
 * Verify a TOTP code against a secret.
 * Allows a 1-step window (previous/current/next time step) for clock drift.
 */
export function verifyToken(token: string, secret: string): boolean {
  if (!/^\d{6}$/.test(token)) return false;

  const decodedSecret = base32Decode(secret);
  if (!decodedSecret) return false;

  const timeStep = Math.floor(Date.now() / 1000 / 30);
  const window = 1; // Allow one step before/after

  for (let offset = -window; offset <= window; offset++) {
    const counter = BigInt(timeStep) + BigInt(offset);
    const expected = generateCode(decodedSecret, counter);
    if (timingSafeEqual(token, expected)) return true;
  }

  return false;
}

/** Generate a 6-digit TOTP code from a secret and counter. */
function generateCode(secret: Buffer, counter: bigint): string {
  const counterBuffer = Buffer.alloc(8);
  for (let i = 7; i >= 0; i--) {
    counterBuffer[i] = Number(counter & BigInt(0xff));
    counter >>= BigInt(8);
  }

  const hmac = crypto.createHmac('sha1', secret).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);

  const code = (binary % 1_000_000).toString().padStart(6, '0');
  return code;
}

/** Constant-time string comparison to prevent timing attacks. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/** Base32 encode (RFC 4648). */
function base32Encode(data: Buffer): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of data) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += alphabet[(value << (5 - bits)) & 31];
  }

  // Pad to multiple of 8
  while (output.length % 8 !== 0) {
    output += '=';
  }

  return output;
}

/** Base32 decode (RFC 4648). */
function base32Decode(encoded: string): Buffer | null {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = encoded.replace(/=+$/, '').toUpperCase();

  if (!/^[A-Z2-7]+$/.test(clean)) return null;

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of clean) {
    const idx = alphabet.indexOf(char);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}
