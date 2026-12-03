import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { organizationController } from './organization.controller.js';
import { organizationModel } from '../models/organization.model.js';
import { authModel } from '../models/auth.model.js';
import { auditModel } from '../models/audit.model.js';

// Use vi.hoisted so mock objects exist before vi.mock factories are hoisted.
const mockDecide = vi.hoisted(() => vi.fn());
const mockSuspend = vi.hoisted(() => vi.fn());
const mockReactivate = vi.hoisted(() => vi.fn());
const mockApproveOrgUsers = vi.hoisted(() => vi.fn());
const mockAuditCreate = vi.hoisted(() => vi.fn());
const mockFindById = vi.hoisted(() => vi.fn());

vi.mock('../models/organization.model.js', () => ({
  organizationModel: {
    findById: mockFindById,
    decide: mockDecide,
    suspend: mockSuspend,
    reactivate: mockReactivate,
  },
}));
vi.mock('../models/auth.model.js', () => ({
  authModel: { approveOrgUsers: mockApproveOrgUsers },
}));
vi.mock('../models/audit.model.js', () => ({
  auditModel: { create: mockAuditCreate },
}));

function makeReq(overrides: any = {}): Request & { user?: any; params?: any; body?: any } {
  return {
    user: { id: 'admin-1', email: 'admin@example.com', kind: 'platform_admin', organizationId: null },
    params: { id: 'org-1' },
    body: {},
    ...overrides,
  } as any;
}

function makeRes(): Response & { statusCode?: number; body?: any; jsonCalls: any[]; statusCalls: number[] } {
  const res: any = { jsonCalls: [], statusCalls: [] };
  res.status = vi.fn((code: number) => { res.statusCalls.push(code); return res; });
  res.json = vi.fn((body: any) => { res.jsonCalls.push(body); res.body = body; return res; });
  res.statusCode = 200;
  return res;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockFindById.mockResolvedValue({ id: 'org-1', name: 'Acme', status: 'pending' });
  mockDecide.mockResolvedValue({ id: 'org-1', status: 'approved', reason: 'ok' });
  mockSuspend.mockResolvedValue({ id: 'org-1', status: 'suspended', reason: null });
  mockReactivate.mockResolvedValue({ id: 'org-1', status: 'approved' });
  mockApproveOrgUsers.mockResolvedValue(undefined);
  mockAuditCreate.mockResolvedValue({ id: 'audit-1', action: 'org.approve' });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('organizationController.decide — audit logging', () => {
  it('approves org and creates audit event', async () => {
    const req = makeReq({ body: { status: 'approved', reason: 'Complete docs' } });
    const res = makeRes();

    await organizationController.decide(req, res);

    expect(mockDecide).toHaveBeenCalledWith('org-1', 'approved', 'Complete docs');
    expect(mockApproveOrgUsers).toHaveBeenCalledWith('org-1', true);
    expect(mockAuditCreate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        action: 'org.approved',
        resourceType: 'organization',
        resourceId: 'org-1',
        oldValue: 'pending',
        newValue: 'approved',
        actorId: 'admin-1',
        actorName: 'admin@example.com',
      }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('approved');
  });

  it('rejects org and creates audit event', async () => {
    const req = makeReq({ body: { status: 'rejected', reason: 'Incomplete PAN' } });
    const res = makeRes();

    await organizationController.decide(req, res);

    expect(mockDecide).toHaveBeenCalledWith('org-1', 'rejected', 'Incomplete PAN');
    expect(mockApproveOrgUsers).toHaveBeenCalledWith('org-1', false);
    expect(mockAuditCreate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        action: 'org.rejected',
        resourceType: 'organization',
        resourceId: 'org-1',
        oldValue: 'pending',
        newValue: 'rejected',
      }),
    );
  });

  it('throws 404 when org not found', async () => {
    mockFindById.mockResolvedValue(null);
    const req = makeReq({ body: { status: 'approved' } });
    const res = makeRes();

    await expect(organizationController.decide(req, res)).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(mockAuditCreate).not.toHaveBeenCalled();
  });
});

describe('organizationController.suspend — audit logging', () => {
  it('suspends org and creates audit event', async () => {
    const req = makeReq({ body: { reason: 'Policy violation' } });
    const res = makeRes();

    await organizationController.suspend(req, res);

    expect(mockSuspend).toHaveBeenCalledWith('org-1', 'Policy violation');
    expect(mockAuditCreate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        action: 'org.suspend',
        resourceType: 'organization',
        resourceId: 'org-1',
        oldValue: 'pending',
        newValue: 'suspended',
      }),
    );
    expect(res.body.status).toBe('suspended');
  });

  it('throws 404 when org not found', async () => {
    mockFindById.mockResolvedValue(null);
    const req = makeReq({ body: {} });
    const res = makeRes();

    await expect(organizationController.suspend(req, res)).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(mockAuditCreate).not.toHaveBeenCalled();
  });
});

describe('organizationController.reactivate — audit logging', () => {
  it('reactivates org and creates audit event', async () => {
    mockFindById.mockResolvedValue({ id: 'org-1', name: 'Acme', status: 'suspended' });
    const req = makeReq({ body: {} });
    const res = makeRes();

    await organizationController.reactivate(req, res);

    expect(mockReactivate).toHaveBeenCalledWith('org-1');
    expect(mockAuditCreate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        action: 'org.reactivate',
        resourceType: 'organization',
        resourceId: 'org-1',
        oldValue: 'suspended',
        newValue: 'approved',
      }),
    );
    expect(res.body.status).toBe('approved');
  });

  it('throws 404 when org not found', async () => {
    mockFindById.mockResolvedValue(null);
    const req = makeReq({ body: {} });
    const res = makeRes();

    await expect(organizationController.reactivate(req, res)).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(mockAuditCreate).not.toHaveBeenCalled();
  });
});
