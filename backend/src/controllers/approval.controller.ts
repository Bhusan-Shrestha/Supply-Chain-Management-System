// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { approvalModel } from '../models/approval.model.js';
import { z } from 'zod';

export const approvalController = {
  async listRules(_req: Request, res: Response) {
    const rules = await approvalModel.listRules();
    res.json(rules);
  },

  async createRule(req: Request, res: Response) {
    const { ruleName, ruleType, conditions, actions } = z.object({
      ruleName: z.string().min(1).max(120),
      ruleType: z.string().min(1).max(50),
      conditions: z.record(z.string(), z.any()).optional(),
      actions: z.array(z.any()).optional(),
    }).parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    if (!orgId) {
      throw Object.assign(new Error('Organization scope is required'), { statusCode: 400, isOperational: true });
    }
    const created = await approvalModel.createRule(id, {
      organizationId: orgId, ruleName, ruleType, conditions, actions,
    });
    res.status(201).json(created);
  },

  async listRequests(req: Request, res: Response) {
    const user = req.user;
    const requests = await approvalModel.listRequests(user.organizationId, user.kind);
    const rows = Array.isArray(requests) ? requests : (requests as any).data ?? (requests as any).items ?? [];
    res.json({ items: rows });
  },

  async getById(req: Request, res: Response) {
    const request = await approvalModel.getById(req.params.id as string);
    if (!request) throw Object.assign(new Error('Approval request not found'), { statusCode: 404, isOperational: true });
    res.json(request);
  },

  async createRequest(req: Request, res: Response) {
    const { requestType, reason } = z.object({
      requestType: z.string().min(1).max(50),
      reason: z.string().optional(),
    }).parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    if (!orgId) {
      throw Object.assign(new Error('Organization scope is required'), { statusCode: 400, isOperational: true });
    }
    const user = req.user;
    const created = await approvalModel.createRequest(id, orgId, { requestType, reason }, user.id, user.email);
    res.status(201).json(created);
  },

  async decide(req: Request, res: Response) {
    const { decision, reason } = z.object({
      decision: z.enum(['approve', 'reject']),
      reason: z.string().optional(),
    }).parse(req.body);
    const user = req.user;
    const result = await approvalModel.decide(req.params.id as string, decision, user.id, reason ?? null);
    res.json(result);
  },
};


