import { describe, expect, it } from 'vitest';
import {
  ORG_PERMISSIONS,
} from '../../../packages/schemas/src/permissions.js';
import { isPermissionAssignable } from './permissions.js';

describe('permission assignment policy', () => {
  it('accepts only catalog permissions valid for the target account kind', () => {
    expect(ORG_PERMISSIONS.every((permission) => isPermissionAssignable('org_admin', permission))).toBe(true);
  });

  it('rejects unknown and cross-role permissions', () => {
    expect(isPermissionAssignable('org_admin', 'not.a.real.permission')).toBe(false);
    expect(isPermissionAssignable('org_admin', 'platform.organization.review')).toBe(false);
  });
});
