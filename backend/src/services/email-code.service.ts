import { randomInt } from 'node:crypto';
import { authModel } from '../models/auth.model.js';
import { sha256 } from '../utils/crypto.js';
import { sendVerifyEmail } from '../utils/mail.js';

export const emailCodeHash = (userId: string, code: string) => sha256(`${userId}:${code}`);

/** Emails a new 6-digit code. Any earlier code for this person stops working. */
export async function sendEmailCode(userId: string, email: string, name: string): Promise<void> {
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  await authModel.setVerificationToken(userId, emailCodeHash(userId, code));
  // Best effort: the person can ask for another code if the mail server is down.
  try {
    await sendVerifyEmail(email, code, name);
  } catch {
    // Delivery failure must not fail the request or reveal whether the account exists.
  }
}
