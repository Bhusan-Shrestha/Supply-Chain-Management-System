// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { dashboardModel } from '../models/dashboard.model.js';
import { z } from 'zod';

const crypto = { randomUUID };

export const dashboardController = {
  /** Organization dashboard: aggregated metrics. */
  async getOrganizationDashboard(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const data = await dashboardModel.getOrganizationDashboard(orgId);
    if (!data) throw Object.assign(new Error('Organization not found'), { statusCode: 404, isOperational: true });
    res.json(data);
  },

  /** List reviews. */
  async listReviews(req: Request, res: Response) {
    const reviews = await dashboardModel.listReviews(req.user?.organizationId ?? null);
    res.json(reviews);
  },

  /** Create a review. */
  async createReview(req: Request, res: Response) {
    const { productId, orderId, rating, comment, reviewerName } = z.object({
      productId: z.string().uuid(), orderId: z.string().uuid().optional(),
      rating: z.number().int().min(1).max(5), comment: z.string().max(1000).optional(),
      reviewerName: z.string().trim().min(2).max(120).optional(),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const user = req.user;
    const created = await dashboardModel.createReview(id, orgId, {
      productId, orderId, rating, comment,
    }, user.id, reviewerName ?? user.email);
    res.status(201).json(created);
  },

  /** Reply to a review. */
  async replyReview(req: Request, res: Response) {
    const { comment, reviewerName } = z.object({
      comment: z.string().min(1).max(1000), reviewerName: z.string().trim().min(2).max(120).optional(),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const user = req.user;
    const created = await dashboardModel.replyReview(id, req.params.id as string, orgId, comment, user.id, reviewerName ?? user.email);
    res.status(201).json(created);
  },
};
