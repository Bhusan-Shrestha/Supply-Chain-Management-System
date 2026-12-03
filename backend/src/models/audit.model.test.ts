import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { auditModel } from './audit.model.js';
import { pool } from '../db/postgres.js';

// Use vi.hoisted so mock objects exist before vi.mock factories are hoisted.
const mockQuery = vi.hoisted(() => vi.fn());

vi.mock('../db/postgres.js', () => ({
  pool: { query: mockQuery },
}));

beforeEach(() => {
  mockQuery.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('auditModel.create', () => {
  it('inserts an audit event with all fields', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await auditModel.create('audit-1', {
      organizationId: 'org-1',
      actorId: 'user-1',
      actorName: 'admin@example.com',
      action: 'org.suspend',
      resourceType: 'organization',
      resourceId: 'org-1',
      oldValue: 'pending',
      newValue: 'suspended',
      ipAddress: '10.0.0.1',
    });

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO audit_events'),
      [
        'audit-1', 'org-1', 'user-1', 'admin@example.com', 'org.suspend',
        'organization', 'org-1', 'pending', 'suspended', '10.0.0.1',
      ],
    );
  });

  it('inserts an audit event with null optional fields', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await auditModel.create('audit-2', {
      organizationId: null,
      actorId: null,
      actorName: 'system',
      action: 'system.startup',
      resourceType: 'system',
      resourceId: null,
      oldValue: null,
      newValue: null,
      ipAddress: null,
    });

    const params = mockQuery.mock.calls[0][1];
    expect(params[1]).toBeNull();
    expect(params[2]).toBeNull();
    expect(params[3]).toBe('system');
    expect(params[4]).toBe('system.startup');
    expect(params[5]).toBe('system');
    expect(params[6]).toBeNull();
    expect(params[7]).toBeNull();
    expect(params[8]).toBeNull();
    expect(params[9]).toBeNull();
  });

  it('returns the created event id and action', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await auditModel.create('audit-3', {
      organizationId: 'org-1',
      actorId: 'user-1',
      actorName: 'admin@example.com',
      action: 'org.approve',
      resourceType: 'organization',
      resourceId: 'org-1',
      oldValue: 'pending',
      newValue: 'approved',
      ipAddress: null,
    });

    expect(result).toMatchObject({ id: 'audit-3', action: 'org.approve' });
  });
});

describe('auditModel.list', () => {
  it('lists audit events with tenant isolation', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await auditModel.list('org-1', 'org_admin', { limit: 50 });

    const sql = mockQuery.mock.calls[0][0];
    const params = mockQuery.mock.calls[0][1];
    expect(sql).toContain('AND organization_id = $1');
    expect(params[0]).toBe('org-1');
  });

  it('filters by action', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await auditModel.list(null, 'platform_admin', { action: 'org.suspend', limit: 50 });

    const sql = mockQuery.mock.calls[0][0];
    expect(sql).toContain('AND action ILIKE');
  });
});

describe('auditModel.getStats', () => {
  it('returns stats with tenant isolation', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    mockQuery.mockResolvedValueOnce({ rows: [] });
    mockQuery.mockResolvedValueOnce({ rows: [] });

    await auditModel.getStats('org-1', 'org_admin');

    expect(mockQuery).toHaveBeenCalledTimes(3);
    const sql = mockQuery.mock.calls[0][0];
    expect(sql).toContain('AND organization_id = $1');
  });
});
