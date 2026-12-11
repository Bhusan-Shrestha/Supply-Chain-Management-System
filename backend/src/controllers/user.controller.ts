// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { authModel } from '../models/auth.model.js';
import { isPermissionAssignable } from '../utils/permissions.js';
import { toUserDetail } from '../utils/user-profile.js';
import { z } from 'zod';

export const userController = {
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
    res.json(toUserDetail(targetUser));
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
      phone: z.string().trim().min(1, 'Enter a phone number').max(30).optional(),
      organizationId: z.string().uuid().optional(),
    }).parse(req.body);

    if (organizationId && organizationId !== actor.organizationId) {
      throw Object.assign(new Error('Cannot move user to another organization'), {
        statusCode: 403, isOperational: true,
      });
    }

    await authModel.updateUser(req.params.id as string, {
      name, email, phone: phone ?? undefined, kind: targetUser.kind, organizationId: actor.organizationId!,
    });
    const updated = await authModel.findById(req.params.id as string);
    if (!updated) throw Object.assign(new Error('User not found'), { statusCode: 404, isOperational: true });
    res.json(toUserDetail(updated));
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
    assertPermissionsAllowed(permissions, targetUser.kind);
    await authModel.setPermissions(req.params.id as string, permissions);
    res.json({ id: req.params.id, permissions });
  },
};

function assertPermissionsAllowed(permissions: string[], userKind: string) {
  if (permissions.some((permission) => !isPermissionAssignable(userKind, permission))) {
    throw Object.assign(new Error('One or more permissions are not allowed for this user type'), {
      statusCode: 403,
      isOperational: true,
    });
  }
}
