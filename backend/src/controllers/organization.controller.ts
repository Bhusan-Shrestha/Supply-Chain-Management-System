// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { organizationModel } from '../models/organization.model.js';
import { auditModel } from '../models/audit.model.js';
import { z } from 'zod';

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
    const verified = req.query.verified === 'true' ? true : req.query.verified === 'false' ? false : undefined;
    const result = await organizationModel.list(verified, user.kind, user.organizationId);
    res.json(result);
  },

  async directory(req: Request, res: Response) {
    const orgs = await organizationModel.directory(req.user?.organizationId ?? null);
    res.json(orgs);
  },

  async getById(req: Request, res: Response) {
    const user = req.user;
    const org = await organizationModel.findById(req.params.id as string);
    if (!org) throw Object.assign(new Error('Organization not found'), { statusCode: 404, isOperational: true, code: 'organization_not_found' });
    // Tenant isolation: users can only view their own org
    if (org.id !== user.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true, code: 'forbidden' });
    }
    res.json(org);
  },

  async update(req: Request, res: Response) {
    const user = req.user;
    const org = await organizationModel.findById(req.params.id as string);
    if (!org) throw Object.assign(new Error('Organization not found'), { statusCode: 404, isOperational: true, code: 'organization_not_found' });
    // Users can only update their own org
    if (org.id !== user.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true, code: 'forbidden' });
    }
    const { name, panVat, mobile, address } = z.object({
      name: z.string().min(2).max(120).optional(),
      type: z.enum(['manufacturer', 'wholesaler', 'retailer']).optional(), // accepted and ignored
      panVat: z.string().min(1).max(60).optional(),
      mobile: z.string().max(30).nullable().optional(),
      address: z
        .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
        .nullable()
        .optional(),
    }).parse(req.body);
    // The organization type decides who it may trade with, so it cannot be changed after sign-up.
    const updated = await organizationModel.update(req.params.id as string, {
      name,
      panVat,
      mobile,
      address,
    });
    await auditAction(
      user,
      req,
      'org.update',
      'organization',
      req.params.id as string,
      null,
      JSON.stringify({ name, panVat, mobile }),
    );
    res.json(updated);
  }
};
