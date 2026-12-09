// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { authModel } from '../models/auth.model.js';
import { isPermissionAssignable } from '../utils/permissions.js';
import { z } from 'zod';

export const userController = {
  async create(req: Request, res: Response) {
    const actor = req.user;
    if (actor.kind !== 'org_admin') {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    const { name, email, permissions, organizationId, kind } = z.object({
      name: z.string().min(1).max(120),
      email: z.string().email(),
      permissions: z.array(z.string()).default([]),
      organizationId: z.string().uuid().optional(),
      kind: z.string().optional(),
    }).parse(req.body);

    assertPermissionsAllowed(permissions);
    const orgId = actor.organizationId;
    if (!orgId) {
      throw Object.assign(new Error('No organization'), { statusCode: 400, isOperational: true });
    }
    if (organizationId && organizationId !== orgId) {
      throw Object.assign(new Error('Cannot create user in another organization'), {
        statusCode: 403, isOperational: true,
      });
    }
    const created = await authModel.createUser({
      name, email, kind: kind ?? 'org_admin', organizationId: orgId, permissions,
    });
    res.status(201).json(created);
  },

  async list(req: Request, res: Response) {
    const user = req.user;
    const users = await authModel.listUsers(user.organizationId ?? null, user.kind);
    res.json(users);
  },

  async getById(req: Request, res: Response) {
    const user = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (targetUser.organizationId !== user.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    res.json(targetUser);
  },

  async update(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (targetUser.organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }

    const { name, email, phone, organizationId } = z.object({
      name: z.string().min(1).max(120).optional(),
      email: z.string().email().optional(),
      phone: z.string().max(30).optional().nullable(),
      organizationId: z.string().uuid().optional(),
    }).parse(req.body);

    if (organizationId && organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Cannot move user to another organization'), {
        statusCode: 403, isOperational: true,
      });
    }

    await authModel.updateUser(req.params.id as string, {
      name, email, phone: phone ?? undefined, kind: 'org_admin', organizationId: actor.organizationId!,
    });
    const updated = await authModel.findById(req.params.id as string);
    res.json(updated);
  },

  async deactivate(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (targetUser.organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    await authModel.setUserActive(req.params.id as string, false);
    res.json({ id: req.params.id, active: false });
  },

  async activate(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (targetUser.organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    await authModel.setUserActive(req.params.id as string, true);
    res.json({ id: req.params.id, active: true });
  },

  async setPermissions(req: Request, res: Response) {
    const actor = req.user;
    const targetUser = await authModel.findById(req.params.id as string);
    if (!targetUser) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    if (targetUser.organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }

    const { permissions } = z.object({ permissions: z.array(z.string()) }).parse(req.body);
    assertPermissionsAllowed(permissions);
    await authModel.setPermissions(req.params.id as string, permissions);
    res.json({ id: req.params.id, permissions });
  },
};

function assertPermissionsAllowed(permissions: string[]) {
  if (permissions.some((permission) => !isPermissionAssignable('org_admin', permission))) {
    throw Object.assign(new Error('One or more permissions are not allowed for this user type'), {
      statusCode: 403,
      isOperational: true,
    });
  }
}
