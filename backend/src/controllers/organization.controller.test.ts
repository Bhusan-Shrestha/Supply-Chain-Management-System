import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';
import { organizationController } from './organization.controller.js';

const mockFindById = vi.hoisted(() => vi.fn());
const mockUpdate = vi.hoisted(() => vi.fn());
const mockAuditCreate = vi.hoisted(() => vi.fn());

vi.mock('../models/organization.model.js', () => ({
  organizationModel: { findById: mockFindById, update: mockUpdate },
}));
vi.mock('../models/audit.model.js', () => ({ auditModel: { create: mockAuditCreate } }));

const makeReq = (overrides: any = {}) =>
  ({
    user: { id: 'u-1', email: 'a@b.c', kind: 'manufacturer', organizationId: 'org-1' },
    params: { id: 'org-1' },
    body: {},
    ...overrides,
  }) as unknown as Request;

const makeRes = () => {
  const res: any = {};
  res.json = vi.fn(() => res);
  res.status = vi.fn(() => res);
  return res as Response;
};

beforeEach(() => {
  vi.clearAllMocks();
  mockFindById.mockResolvedValue({ id: 'org-1', name: 'Acme', verified: true });
  mockUpdate.mockResolvedValue({ id: 'org-1', name: 'Acme Ltd' });
  mockAuditCreate.mockResolvedValue({ id: 'audit-1' });
});

describe('organizationController.update', () => {
  it('updates the own organization and writes an audit event', async () => {
    const res = makeRes();
    await organizationController.update(makeReq({ body: { name: 'Acme Ltd' } }), res);

    expect(mockUpdate).toHaveBeenCalledWith('org-1', expect.objectContaining({ name: 'Acme Ltd' }));
    expect(mockAuditCreate).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ action: 'org.update', organizationId: 'org-1' }));
    expect(res.json).toHaveBeenCalledWith({ id: 'org-1', name: 'Acme Ltd' });
  });

  it('never changes the organization type, because it decides who it may trade with', async () => {
    await organizationController.update(makeReq({ body: { name: 'Acme Ltd', type: 'retailer' } }), makeRes());
    expect(mockUpdate.mock.calls[0]?.[1]).not.toHaveProperty('type');
  });

  it("refuses another company's organization", async () => {
    mockFindById.mockResolvedValue({ id: 'org-2', name: 'Other' });
    await expect(organizationController.update(makeReq({ params: { id: 'org-2' }, body: { name: 'x' } }), makeRes()))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown organization', async () => {
    mockFindById.mockResolvedValue(null);
    await expect(organizationController.update(makeReq({ body: { name: 'x' } }), makeRes()))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('organizationController.getById', () => {
  it('only shows the own organization', async () => {
    mockFindById.mockResolvedValue({ id: 'org-2' });
    await expect(organizationController.getById(makeReq({ params: { id: 'org-2' } }), makeRes()))
      .rejects.toMatchObject({ statusCode: 403 });
  });
});
