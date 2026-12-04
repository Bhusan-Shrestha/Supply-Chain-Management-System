// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import { getMongo } from '../db/mongo.js';
import { sendMail, sendVerifyEmail, sendPasswordReset } from '../utils/mail.js';

/**
 * Email job queue for retryable email delivery.
 * Jobs are stored in MongoDB and processed with exponential backoff retries.
 */
export const emailJobModel = {
  /** Create an email job. */
  async createJob(jobType: 'verify_email' | 'password_reset' | 'order_confirmation' | 'order_rejected' | 'order_shipped' | 'order_delivered' | 'order_cancelled' | 'credit_note' | 'approval_decision',
    to: string, templateData: Record<string, unknown>, options: { organizationId?: string; userId?: string } = {}) {
    const db = getMongo();
    const job = {
      id: randomUUID(),
      jobType,
      to,
      templateData,
      organizationId: options.organizationId ?? null,
      userId: options.userId ?? null,
      status: 'pending',
      attempts: 0,
      maxAttempts: 5,
      nextAttemptAt: new Date(),
      error: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await db.collection('email_jobs').insertOne(job);
    return job;
  },

  /** Get pending email jobs ready to process. */
  async getPendingJobs(limit = 50) {
    const db = getMongo();
    const now = new Date();
    return db.collection('email_jobs')
      .find({
        status: 'pending',
        nextAttemptAt: { $lte: now },
      })
      .sort({ nextAttemptAt: 1 })
      .limit(limit)
      .toArray();
  },

  /** Mark a job as completed. */
  async markCompleted(jobId: string) {
    const db = getMongo();
    await db.collection('email_jobs').updateOne(
      { id: jobId },
      { $set: { status: 'completed', updatedAt: new Date() } },
    );
  },

  /** Mark a job as failed with error message and schedule retry. */
  async markFailed(jobId: string, error: string) {
    const db = getMongo();
    const job = await db.collection('email_jobs').findOne({ id: jobId });
    if (!job) return;

    const attempts = (job.attempts ?? 0) + 1;
    const maxAttempts = job.maxAttempts ?? 5;

    if (attempts >= maxAttempts) {
      await db.collection('email_jobs').updateOne(
        { id: jobId },
        {
          $set: {
            status: 'failed',
            attempts,
            error,
            updatedAt: new Date(),
          },
        },
      );
    } else {
      // Exponential backoff: 1min, 5min, 30min, 2h, 12h
      const backoffMinutes = [1, 5, 30, 120, 720][Math.min(attempts - 1, 4)] ?? 720;
      const nextAttemptAt = new Date(Date.now() + backoffMinutes * 60 * 1000);
      await db.collection('email_jobs').updateOne(
        { id: jobId },
        {
          $set: {
            status: 'pending',
            attempts,
            error,
            nextAttemptAt,
            updatedAt: new Date(),
          },
        },
      );
    }
  },

  /** Get failed jobs for inspection. */
  async getFailedJobs(limit = 50) {
    const db = getMongo();
    return db.collection('email_jobs')
      .find({ status: 'failed' })
      .sort({ updatedAt: -1 })
      .limit(limit)
      .toArray();
  },
};

/**
 * Process a single email job based on its type.
 */
export async function processEmailJob(job: any): Promise<void> {
  switch (job.jobType) {
    case 'verify_email':
      await sendVerifyEmail(job.to, job.templateData.token, job.templateData.userName);
      break;
    case 'password_reset':
      await sendPasswordReset(job.to, job.templateData.token, job.templateData.userName);
      break;
    case 'order_confirmation':
      await sendMail({
        to: job.to,
        subject: `Order Confirmation - ${job.templateData.orderNumber}`,
        text: `Your order ${job.templateData.orderNumber} has been confirmed. Total: ${job.templateData.total}`,
        html: `
          <h2>Order Confirmation</h2>
          <p>Your order <strong>${job.templateData.orderNumber}</strong> has been confirmed.</p>
          <p>Total: ${job.templateData.total}</p>
        `,
      });
      break;
    case 'order_rejected':
      await sendMail({
        to: job.to,
        subject: `Order Rejected - ${job.templateData.orderNumber}`,
        text: `Your order ${job.templateData.orderNumber} has been rejected. Reason: ${job.templateData.reason ?? 'No reason provided'}`,
        html: `
          <h2>Order Rejected</h2>
          <p>Your order <strong>${job.templateData.orderNumber}</strong> has been rejected.</p>
          ${job.templateData.reason ? `<p>Reason: ${job.templateData.reason}</p>` : ''}
        `,
      });
      break;
    case 'order_shipped':
      await sendMail({
        to: job.to,
        subject: `Order Shipped - ${job.templateData.orderNumber}`,
        text: `Your order ${job.templateData.orderNumber} has been shipped.`,
        html: `
          <h2>Order Shipped</h2>
          <p>Your order <strong>${job.templateData.orderNumber}</strong> has been shipped.</p>
        `,
      });
      break;
    case 'order_delivered':
      await sendMail({
        to: job.to,
        subject: `Order Delivered - ${job.templateData.orderNumber}`,
        text: `Your order ${job.templateData.orderNumber} has been delivered.`,
        html: `
          <h2>Order Delivered</h2>
          <p>Your order <strong>${job.templateData.orderNumber}</strong> has been delivered.</p>
        `,
      });
      break;
    case 'order_cancelled':
      await sendMail({
        to: job.to,
        subject: `Order Cancelled - ${job.templateData.orderNumber}`,
        text: `Your order ${job.templateData.orderNumber} has been cancelled. Reason: ${job.templateData.reason ?? 'No reason provided'}`,
        html: `
          <h2>Order Cancelled</h2>
          <p>Your order <strong>${job.templateData.orderNumber}</strong> has been cancelled.</p>
          ${job.templateData.reason ? `<p>Reason: ${job.templateData.reason}</p>` : ''}
        `,
      });
      break;
    case 'credit_note':
      await sendMail({
        to: job.to,
        subject: `Credit Note Issued - ${job.templateData.amount}`,
        text: `A credit note of ${job.templateData.amount} has been issued. Reason: ${job.templateData.reason}`,
        html: `
          <h2>Credit Note Issued</h2>
          <p>A credit note of <strong>${job.templateData.amount}</strong> has been issued.</p>
          <p>Reason: ${job.templateData.reason}</p>
        `,
      });
      break;
    case 'approval_decision':
      await sendMail({
        to: job.to,
        subject: `Organization ${job.templateData.decision}`,
        text: `Your organization registration has been ${job.templateData.decision}. ${job.templateData.reason ?? ''}`,
        html: `
          <h2>Organization ${job.templateData.decision.charAt(0).toUpperCase() + job.templateData.decision.slice(1)}</h2>
          <p>Your organization registration has been <strong>${job.templateData.decision}</strong>.</p>
          ${job.templateData.reason ? `<p>Reason: ${job.templateData.reason}</p>` : ''}
        `,
      });
      break;
    default:
      throw new Error(`Unknown email job type: ${job.jobType}`);
  }
}

