// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { authModel } from '../models/auth.model.js';
import { isPermissionAssignable } from '../utils/permissions.js';
import { z } from 'zod';

function assertPermissionsAllowed(targetKind: string, permissions: string[]) {
  if (permissions.some((permission) => !isPermissionAssignable(targetKind, permission))) {
    throw Object.assign(new Error('One or more permissions are not allowed for this user type'), {
      statusCode: 403,
      isOperational: true,
    });
  }
}

export const userController = {
  async create(req: Request, res: Response) {
    const actor = req.user;
    if (actor.kind !== 'platform_admin' && actor.kind !== 'org_admin') {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    const { name, email, kind, organizationId, permissions } = z.object({
      name: z.string().min(1).max(120),
      email: z.string().email(),
      kind: z.enum(['customer', 'org_admin', 'member']).default('member'),
      organizationId: z.string().uuid().optional().nullable(),
      permissions: z.array(z.string()).default([]),
    }).parse(req.body);

    assertPermissionsAllowed(kind, permissions);
    if (actor.kind !== 'platform_admin' && (!actor.organizationId
      || (organizationId != null && organizationId !== actor.organizationId))) {
      throw Object.assign(new Error('Organization admins can only create users in their organization'), {
        statusCode: 403,
        isOperational: true,
      });
    }
    const orgId = actor.kind === 'platform_admin' ? organizationId ?? null : actor.organizationId;
    const created = await authModel.createUser({
      name, email, kind, organizationId: orgId, permissions,
    });
    res.status(201).json(created);
  },

  async list(req: Request, res: Response) {
    const user = req.user;
    const users = await authModel.listUsers(user.organizationId, user.kind);
    res.json(users);
  },

  async getById(req: Request, res: Response) {
    const user = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    // Tenant isolation: non-platform admins can only view users in their own org
    if (user.kind !== 'platform_admin' && targetUser.organizationId !== user.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    res.json(targetUser);
  },

  async update(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (actor.kind !== 'platform_admin' && targetUser.organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }

    const { name, email, phone, kind, organizationId } = z.object({
      name: z.string().min(1).max(120).optional(),
      email: z.string().email().optional(),
      phone: z.string().max(30).optional().nullable(),
      kind: z.enum(['customer', 'org_admin', 'member']).optional(),
      organizationId: z.string().uuid().optional().nullable(),
    }).parse(req.body);

    if (actor.kind !== 'platform_admin' && organizationId !== undefined) {
      throw Object.assign(new Error('Only platform admins can change a user organization'), {
        statusCode: 403,
        isOperational: true,
      });
    }

    await authModel.updateUser(req.params.id as string, {
      name, email, phone: phone ?? undefined, kind, organizationId: organizationId ?? undefined,
    });
    const updated = await authModel.findById(req.params.id as string);
    res.json(updated);
  },

  async deactivate(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (actor.kind !== 'platform_admin' && targetUser.organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    await authModel.setUserActive(req.params.id as string, false);
    res.json({ id: req.params.id, active: false });
  },

  async activate(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (actor.kind !== 'platform_admin' && targetUser.organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    await authModel.setUserActive(req.params.id as string, true);
    res.json({ id: req.params.id, active: true });
  },

  async lock(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (actor.kind !== 'platform_admin') {
      throw Object.assign(new Error('Only platform admin can lock users'), { statusCode: 403, isOperational: true });
    }
    await authModel.lockUser(req.params.id as string);
    res.json({ id: req.params.id, locked: true });
  },

  async unlock(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (actor.kind !== 'platform_admin') {
      throw Object.assign(new Error('Only platform admin can unlock users'), { statusCode: 403, isOperational: true });
    }
    await authModel.unlockUser(req.params.id as string);
    res.json({ id: req.params.id, locked: false });
  },

  async setPermissions(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (actor.kind !== 'platform_admin' && targetUser.organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }

    const { permissions } = z.object({ permissions: z.array(z.string()) }).parse(req.body);
    assertPermissionsAllowed(targetUser.kind, permissions);
    await authModel.setPermissions(req.params.id as string, permissions);
    res.json({ id: req.params.id, permissions });
  },
};


