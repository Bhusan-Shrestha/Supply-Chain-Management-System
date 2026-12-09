// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import { getMongo } from '../db/mongo.js';
import { sendVerifyEmail, sendPasswordReset } from '../utils/mail.js';

/**
 * Email job queue for retryable email delivery.
 * Jobs are stored in MongoDB and processed with exponential backoff retries.
 */
export const emailJobModel = {
  /** Create an email job. */
  async createJob(jobType: 'verify_email' | 'password_reset',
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
    default:
      throw new Error(`Unknown email job type: ${job.jobType}`);
  }
}

