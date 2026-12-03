import jwtLib from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';
import { config } from '../config/index.js';

const secret = config.JWT_SECRET;

export const jwt = {
  signToken(payload: Record<string, unknown>, options: SignOptions = {}): string {
    return jwtLib.sign(payload, secret, { algorithm: 'HS256', expiresIn: '15m', ...options });
  },
  verifyToken(token: string): any {
    return jwtLib.verify(token, secret, { complete: true });
  },
};

export async function signAccessToken(
  userId: string,
  email: string,
  kind: string,
  organizationId: string | null,
  sessionId: string,
  permissions: string[] = [],
): Promise<string> {
  return jwt.signToken({
    sub: userId,
    email,
    kind,
    org: organizationId,
    sid: sessionId,
    permissions,
  }, { expiresIn: '15m' });
}

export async function signRefreshToken(userId: string, sessionId: string): Promise<string> {
  return jwt.signToken({ sub: userId, sid: sessionId, type: 'refresh' }, { expiresIn: '7d' });
}

export async function signEmailVerificationToken(userId: string, email: string): Promise<string> {
  return jwt.signToken({ sub: userId, email, type: 'email_verification' }, { expiresIn: '24h' });
}

export async function signPasswordResetToken(userId: string, email: string): Promise<string> {
  return jwt.signToken({ sub: userId, email, type: 'password_reset' }, { expiresIn: '1h' });
}

export function verifyEmailVerificationToken(token: string): any {
  return jwt.verifyToken(token);
}

export function verifyPasswordResetToken(token: string): any {
  return jwt.verifyToken(token);
}
