import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config/index.js';
import { logger } from './logger.js';

let transporter: Transporter | null = null;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

function getTransporter(): Transporter {
  if (!transporter) {
    const auth = config.MAIL_USER && config.MAIL_PASSWORD
      ? { user: config.MAIL_USER, pass: config.MAIL_PASSWORD }
      : undefined;
    transporter = nodemailer.createTransport({
      host: config.MAIL_HOST ?? 'localhost',
      port: config.MAIL_PORT ?? 1025,
      secure: config.MAIL_PORT === 465,
      // Never send the password over an unencrypted connection. Mailpit has no auth and no TLS.
      requireTLS: Boolean(auth),
      auth,
    });
  }
  return transporter;
}

export interface MailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Send an email over SMTP. */
export async function sendMail(options: MailOptions): Promise<void> {
  const transport = getTransporter();
  // Callers swallow send errors, so this log is the only trace of one.
  const info = await transport.sendMail({
    from: config.FROM_EMAIL ?? 'scms@localhost',
    to: options.to,
    subject: options.subject,
    text: options.text,
    html: options.html,
  }).catch((err: { code?: string; responseCode?: number; command?: string }) => {
    logger.error({ event: 'mail.failed', code: err.code, responseCode: err.responseCode, command: err.command, subject: options.subject }, 'Email failed');
    throw err;
  });
  logger.info({ event: 'mail.sent', messageId: info.messageId, subject: options.subject }, 'Email sent');
}

/** Send the 6-digit code that proves an email address. */
export async function sendVerifyEmail(to: string, code: string, userName: string): Promise<void> {
  await sendMail({
    to,
    subject: 'Your SCMS verification code',
    text: `Hi ${userName},\n\nYour SCMS verification code is ${code}\n\nIt expires in 1 hour, and a newer code replaces it.\n\n— SCMS Platform`,
    html: `
      <h2>Verify your SCMS account</h2>
      <p>Hi ${escapeHtml(userName)},</p>
      <p>Your verification code is:</p>
      <p style="font-size:28px;font-weight:bold;letter-spacing:6px;">${code}</p>
      <p>It expires in 1 hour, and a newer code replaces it.</p>
      <p>— SCMS Platform</p>
    `,
  });
}

/** Send a password reset link. */
export async function sendPasswordReset(to: string, token: string, userName: string): Promise<void> {
  const resetUrl = `${config.FRONTEND_URL}/reset-password?token=${encodeURIComponent(token)}`;
  await sendMail({
    to,
    subject: 'Reset your SCMS password',
    text: `Hi ${userName},\n\nYou requested a password reset. Click the link below to set a new password:\n${resetUrl}\n\nThis link expires in 1 hour.\n\n— SCMS Platform`,
    html: `
      <h2>Reset your SCMS password</h2>
      <p>Hi ${escapeHtml(userName)},</p>
      <p>You requested a password reset. Click the button below to set a new password:</p>
      <p><a href="${resetUrl}" style="background:#367BF6;color:#fff;padding:10px 20px;text-decoration:none;border-radius:4px;">Reset Password</a></p>
      <p>This link expires in 1 hour.</p>
      <p>— SCMS Platform</p>
    `,
  });
}
