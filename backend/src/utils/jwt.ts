import jwtLib from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';
import { config } from '../config/index.js';

const secret = config.JWT_SECRET!; // Guaranteed set: production guard rejects missing/weak JWT_SECRET; tests set it via setup.ts

export const jwt = {
  signToken(payload: Record<string, unknown>, options: SignOptions = {}): string {
    return jwtLib.sign(payload, secret, { algorithm: 'HS256', expiresIn: '15m', issuer: config.JWT_ISSUER, audience: config.JWT_AUDIENCE, ...options });
  },
  verifyToken(token: string): unknown {
    return jwtLib.verify(token, secret, { algorithms: ['HS256'], issuer: config.JWT_ISSUER, audience: config.JWT_AUDIENCE, complete: true });
  },
};

export function signAccessToken(
  userId: string,
  email: string,
  kind: string,
  organizationId: string | null,
  sessionId: string,
  permissions: string[] = [],
): string {
  return jwt.signToken({
    sub: userId,
    email,
    kind,
    org: organizationId,
    sid: sessionId,
    permissions,
  }, { expiresIn: '15m' });
}

export function signRefreshToken(userId: string, sessionId: string): string {
  return jwt.signToken({ sub: userId, sid: sessionId, type: 'refresh' }, { expiresIn: '7d' });
}

export function signEmailVerificationToken(userId: string, email: string): string {
  return jwt.signToken({ sub: userId, email, type: 'email_verification' }, { expiresIn: '24h' });
}

export function signPasswordResetToken(userId: string, email: string): string {
  return jwt.signToken({ sub: userId, email, type: 'password_reset' }, { expiresIn: '1h' });
}

export function verifyEmailVerificationToken(token: string): unknown {
  return jwt.verifyToken(token);
}

export function verifyPasswordResetToken(token: string): unknown {
  return jwt.verifyToken(token);
}
