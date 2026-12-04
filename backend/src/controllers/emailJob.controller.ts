// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { getMongo } from '../db/mongo.js';
import { emailJobModel, processEmailJob } from '../models/emailJob.model.js';

export const emailJobController = {
  /** Process pending email jobs (internal/cron endpoint). */
  async processJobs(req: Request, res: Response) {
    const limit = Math.min(Number(req.query.limit ?? 50), 200);
    const jobs = await emailJobModel.getPendingJobs(limit);

    const results: Array<{ jobId: string; status: 'completed' | 'failed'; error?: string }> = [];

    for (const job of jobs) {
      try {
        await processEmailJob(job);
        await emailJobModel.markCompleted(job.id);
        results.push({ jobId: job.id, status: 'completed' });
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        await emailJobModel.markFailed(job.id, errorMessage);
        results.push({ jobId: job.id, status: 'failed', error: errorMessage });
      }
    }

    res.json({ processed: results.length, results });
  },

  /** List failed email jobs for inspection/retry. */
  async listFailedJobs(req: Request, res: Response) {
    const limit = Math.min(Number(req.query.limit ?? 50), 200);
    const jobs = await emailJobModel.getFailedJobs(limit);
    res.json(jobs);
  },

  /** Retry a failed email job. */
  async retryFailedJob(req: Request, res: Response) {
    const db = getMongo();
    const job = await db.collection('email_jobs').findOne({ id: req.params.id });
    if (!job) throw Object.assign(new Error('Email job not found'), { statusCode: 404, isOperational: true });
    if (job.status !== 'failed') throw Object.assign(new Error('Job is not in failed state'), { statusCode: 400, isOperational: true });

    await db.collection('email_jobs').updateOne(
      { id: req.params.id },
      {
        $set: { status: 'pending', attempts: 0, error: null, nextAttemptAt: new Date(), updatedAt: new Date() },
      },
    );
    res.json({ id: req.params.id, status: 'pending' });
  },
};

