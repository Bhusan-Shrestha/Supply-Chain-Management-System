import { randomInt } from 'node:crypto';
import { authModel } from '../models/auth.model.js';
import { sha256 } from '../utils/crypto.js';
import { sendVerifyEmail } from '../utils/mail.js';

export const emailCodeHash = (userId: string, code: string) => sha256(`${userId}:${code}`);

/** Emails a new 6-digit code. Any earlier code for this person stops working. */
export async function sendEmailCode(userId: string, email: string, name: string): Promise<void> {
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  await authModel.setVerificationToken(userId, emailCodeHash(userId, code));
  // Sent in the background so nobody waits for the mail service. A failure is logged there, must not
  // reveal whether the account exists, and the person can ask for another code.
  void sendVerifyEmail(email, code, name).catch(() => undefined);
}
