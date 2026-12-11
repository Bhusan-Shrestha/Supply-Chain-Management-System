// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { auditModel } from '../models/audit.model.js';
import { parsePagination } from '../utils/pagination.js';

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
      limit: parsePagination(req.query, 50, 200).limit,
    };
    const result = await auditModel.list(user.organizationId, user.kind, opts);
    res.json(result);
  },



};


