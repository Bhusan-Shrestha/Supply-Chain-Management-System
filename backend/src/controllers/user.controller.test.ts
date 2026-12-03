import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authModel } from '../models/auth.model.js';
import { userController } from './user.controller.js';

vi.mock('../models/auth.model.js', () => ({
  authModel: {
    createUser: vi.fn(),
    findById: vi.fn(),
    setPermissions: vi.fn(),
    updateUser: vi.fn(),
  },
}));

const orgId = '11111111-1111-4111-8111-111111111111';

function makeRes() {
  return { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any;
}

describe('userController platform permission assignment', () => {
  beforeEach(() => vi.clearAllMocks());

  it('prevents organization admins from assigning platform permissions', async () => {
    vi.mocked(authModel.findById).mockResolvedValue({
      id: 'target-user', organizationId: orgId,
    } as any);
    const req = {
      user: { id: 'org-admin', kind: 'org_admin', organizationId: orgId },
      params: { id: 'target-user' },
      body: { permissions: ['platform.organization.review'] },
    } as any;

    await expect(userController.setPermissions(req, makeRes())).rejects.toMatchObject({ statusCode: 403 });
    expect(authModel.setPermissions).not.toHaveBeenCalled();
  });

  it('prevents organization admins from creating users with platform permissions', async () => {
    const req = {
      user: { id: 'org-admin', kind: 'org_admin', organizationId: orgId },
      body: {
        name: 'Member',
        email: 'member@example.com',
        kind: 'member',
        permissions: ['platform.organization.review'],
      },
    } as any;

    await expect(userController.create(req, makeRes())).rejects.toMatchObject({ statusCode: 403 });
    expect(authModel.createUser).not.toHaveBeenCalled();
  });

  it('prevents organization admins from moving users to another organization', async () => {
    vi.mocked(authModel.findById).mockResolvedValue({
      id: 'target-user', organizationId: orgId,
    } as any);
    const req = {
      user: { id: 'org-admin', kind: 'org_admin', organizationId: orgId },
      params: { id: 'target-user' },
      body: { organizationId: '22222222-2222-4222-8222-222222222222' },
    } as any;

    await expect(userController.update(req, makeRes())).rejects.toMatchObject({ statusCode: 403 });
    expect(authModel.updateUser).not.toHaveBeenCalled();
  });
});
