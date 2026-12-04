// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { organizationModel } from '../models/organization.model.js';
import { authModel } from '../models/auth.model.js';
import { auditModel } from '../models/audit.model.js';
import { z } from 'zod';

const crypto = { randomUUID };

function auditAction(
  user: any,
  req: Request,
  action: string,
  resourceType: string,
  resourceId: string | null,
  oldValue: string | null,
  newValue: string | null,
) {
  return auditModel.create(randomUUID(), {
    organizationId: user?.organizationId ?? null,
    actorId: user?.id,
    actorName: user?.email ?? 'system',
    action,
    resourceType,
    resourceId,
    oldValue: oldValue ?? null,
    newValue: newValue ?? null,
    ipAddress: req.ip ?? null,
  });
}

export const organizationController = {
  async list(req: Request, res: Response) {
    const user = req.user;
    const status = req.query.status as string | undefined;
    const result = await organizationModel.list(status, user.kind, user.organizationId);
    res.json(result);
  },

  async getById(req: Request, res: Response) {
    const user = req.user;
    const org = await organizationModel.findById(req.params.id as string);
    if (!org) throw Object.assign(new Error('Organization not found'), { statusCode: 404, isOperational: true });
    // Tenant isolation: non-platform admins can only view their own org
    if (user.kind !== 'platform_admin' && org.id !== user.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    res.json(org);
  },

  async register(req: Request, res: Response) {
    const { name, type, panVat, mobile, address } = z.object({
      name: z.string().min(1).max(120),
      type: z.enum(['manufacturer', 'wholesaler', 'retailer']),
      panVat: z.string().min(1).max(60),
      mobile: z.string().min(1).max(30).optional(),
      address: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
    }).parse(req.body);

    if (await organizationModel.panVatTaken(panVat)) {
      return res.json({ status: 'existing', emailVerificationRequired: false });
    }
    const id = crypto.randomUUID();
    await organizationModel.create(id, name, type, panVat, mobile ?? null, address ?? {});
    res.status(201).json({ status: 'pending', emailVerificationRequired: false });
  },

  async decide(req: Request, res: Response) {
    const { status, reason } = z.object({
      status: z.enum(['approved', 'rejected']),
      reason: z.string().optional(),
    }).parse(req.body);
    const user = req.user;
    const org = await organizationModel.findById(req.params.id as string);
    if (!org) throw Object.assign(new Error('Organization not found'), { statusCode: 404, isOperational: true });
    const oldStatus = org.status;
    const approved = status === 'approved';
    await organizationModel.decide(req.params.id as string, status, reason);
    await authModel.approveOrgUsers(req.params.id as string, approved);
    await auditAction(
      user,
      req,
      `org.${status}`,
      'organization',
      req.params.id as string,
      oldStatus,
      status,
    );
    res.json({ id: req.params.id as string, status, reason });
  },

  async suspend(req: Request, res: Response) {
    const { reason } = z.object({ reason: z.string().optional() }).parse(req.body);
    const user = req.user;
    const org = await organizationModel.findById(req.params.id as string);
    if (!org) throw Object.assign(new Error('Organization not found'), { statusCode: 404, isOperational: true });
    const oldStatus = org.status;
    const result = await organizationModel.suspend(req.params.id as string, reason);
    await auditAction(
      user,
      req,
      'org.suspend',
      'organization',
      req.params.id as string,
      oldStatus,
      'suspended',
    );
    res.json(result);
  },

  async reactivate(req: Request, res: Response) {
    const user = req.user;
    const org = await organizationModel.findById(req.params.id as string);
    if (!org) throw Object.assign(new Error('Organization not found'), { statusCode: 404, isOperational: true });
    const oldStatus = org.status;
    const result = await organizationModel.reactivate(req.params.id as string);
    await auditAction(
      user,
      req,
      'org.reactivate',
      'organization',
      req.params.id as string,
      oldStatus,
      'approved',
    );
    res.json(result);
  },
};


