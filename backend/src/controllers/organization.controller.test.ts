import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response } from 'express';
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
    user: { id: 'admin-1', email: 'admin@example.com', kind: 'manufacturer', organizationId: 'org-1' },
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
  mockFindById.mockResolvedValue({ id: 'org-1', name: 'Acme', verified: false });
  mockDecide.mockResolvedValue({ id: 'org-1', verified: true, reason: 'ok' });
  mockSuspend.mockResolvedValue({ id: 'org-1', verified: false, reason: null });
  mockReactivate.mockResolvedValue({ id: 'org-1', verified: true });
  mockAuditCreate.mockResolvedValue({ id: 'audit-1', action: 'org.verified' });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('organizationController.decide — audit logging', () => {
  it('approves org and creates audit event', async () => {
    const req = makeReq({ body: { verified: true, reason: 'Complete docs' } });
    const res = makeRes();

    await organizationController.decide(req, res);

    expect(mockDecide).toHaveBeenCalledWith('org-1', true, 'Complete docs');
    expect(mockAuditCreate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        action: 'org.verified',
        resourceType: 'organization',
        resourceId: 'org-1',
        oldValue: 'false',
        newValue: 'true',
        actorId: 'admin-1',
        actorName: 'admin@example.com',
      }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.verified).toBe(true);
  });

  it('rejects org and creates audit event', async () => {
    const req = makeReq({ body: { verified: false, reason: 'Incomplete PAN' } });
    const res = makeRes();

    await organizationController.decide(req, res);

    expect(mockDecide).toHaveBeenCalledWith('org-1', false, 'Incomplete PAN');
    expect(mockAuditCreate).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        action: 'org.rejected',
        resourceType: 'organization',
        resourceId: 'org-1',
        oldValue: 'false',
        newValue: 'false',
      }),
    );
  });

  it('throws 404 when org not found', async () => {
    mockFindById.mockResolvedValue(null);
    const req = makeReq({ body: { verified: true } });
    const res = makeRes();

    await expect(organizationController.decide(req, res)).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(mockAuditCreate).not.toHaveBeenCalled();
  });
});

describe('organizationController.suspend — audit logging', () => {
  it('suspends org and creates audit event', async () => {
    mockFindById.mockResolvedValue({ id: 'org-1', name: 'Acme', verified: true });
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
        oldValue: 'true',
        newValue: 'false',
      }),
    );
    expect(res.body.verified).toBe(false);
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
    mockFindById.mockResolvedValue({ id: 'org-1', name: 'Acme', verified: false });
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
        oldValue: 'false',
        newValue: 'true',
      }),
    );
    expect(res.body.verified).toBe(true);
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