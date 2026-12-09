// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { auditModel } from '../models/audit.model.js';
import { z } from 'zod';

export const auditController = {
  /** List audit events with search, filters, and cursor pagination. */
  async list(req: Request, res: Response) {
    const user = req.user;
    const opts = {
      action: req.query.action as string | undefined,
      resourceType: req.query.resourceType as string | undefined,
      resourceId: req.query.resourceId as string | undefined,
      actorId: req.query.actorId as string | undefined,
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
      cursor: req.query.cursor as string | undefined,
      limit: Math.min(Number(req.query.limit ?? 50), 200),
    };
    const result = await auditModel.list(user.organizationId, user.kind, opts);
    res.json(result);
  },

  /** Get one audit event by id. */
  async getById(req: Request, res: Response) {
    const event = await auditModel.getById(req.params.id as string);
    if (!event) throw Object.assign(new Error('Audit event not found'), { statusCode: 404, isOperational: true });
    res.json(event);
  },

  /** Create an audit event. */
  async create(req: Request, res: Response) {
    const { action, resourceType, resourceId, oldValue, newValue } = z.object({
      action: z.string().min(1).max(100),
      resourceType: z.string().min(1).max(100),
      resourceId: z.string().uuid().optional(),
      oldValue: z.string().optional(),
      newValue: z.string().optional(),
    }).parse(req.body);
    const id = randomUUID();
    const created = await auditModel.create(id, {
      organizationId: req.user?.organizationId ?? null,
      actorId: req.user?.id,
      actorName: req.user?.email,
      action, resourceType, resourceId: resourceId ?? null,
      oldValue: oldValue ?? null, newValue: newValue ?? null,
      ipAddress: req.ip ?? null,
    });
    res.status(201).json(created);
  },

  /** Get audit summary statistics. */
  async getStats(req: Request, res: Response) {
    const user = req.user;
    const stats = await auditModel.getStats(user.organizationId, user.kind);
    res.json(stats);
  },
};


