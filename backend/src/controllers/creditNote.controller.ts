// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { creditNoteModel } from '../models/creditNote.model.js';
import { z } from 'zod';

export const creditNoteController = {
  async list(req: Request, res: Response) {
    const user = req.user;
    const orderId =
      (req.params.id as string | undefined) ??
      (req.query.orderId as string | undefined) ??
      null;
    const creditNotes = await creditNoteModel.list(orderId, user.organizationId, user.kind);
    res.json(creditNotes);
  },

  async getById(req: Request, res: Response) {
    const creditNote = await creditNoteModel.getById(req.params.id as string);
    if (!creditNote) throw Object.assign(new Error('Credit note not found'), { statusCode: 404, isOperational: true });
    res.json(creditNote);
  },

  async create(req: Request, res: Response) {
    const { orderId, amount, reason } = z.object({
      orderId: z.string().uuid(),
      amount: z.string().regex(/^\d+\.\d{2}$/),
      reason: z.string().min(1).max(500),
    }).parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await creditNoteModel.create(id, orderId, orgId, amount, reason);
    res.status(201).json(created);
  },
};



