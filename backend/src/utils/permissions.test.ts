import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  CUSTOMER_PERMISSIONS,
  ORG_PERMISSIONS,
} from '../../../packages/schemas/src/permissions.js';
import { isPermissionAssignable } from './permissions.js';

describe('permission assignment policy', () => {
  it('accepts only catalog permissions valid for the target account kind', () => {
    expect(ORG_PERMISSIONS.every((permission) => isPermissionAssignable('member', permission))).toBe(true);
    expect(CUSTOMER_PERMISSIONS.every((permission) => isPermissionAssignable('customer', permission))).toBe(true);
    expect(ALL_PERMISSIONS.every((permission) => isPermissionAssignable('platform_admin', permission))).toBe(true);
  });

  it('rejects unknown and cross-role permissions', () => {
    expect(isPermissionAssignable('member', 'not.a.real.permission')).toBe(false);
    expect(isPermissionAssignable('customer', 'product.delete')).toBe(false);
    expect(isPermissionAssignable('member', 'cart.manage')).toBe(false);
    expect(isPermissionAssignable('org_admin', 'platform.organization.review')).toBe(false);
  });
});
