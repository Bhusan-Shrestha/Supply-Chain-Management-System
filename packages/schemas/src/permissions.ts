import { z } from 'zod';

export const ROLE_KINDS = ['platform_admin', 'org_admin', 'member', 'customer'] as const;
export type RoleKind = (typeof ROLE_KINDS)[number];

export const ORG_TYPES = ['manufacturer', 'wholesaler', 'retailer'] as const;
export type OrgType = (typeof ORG_TYPES)[number];

export const PARTY_TYPES = [...ORG_TYPES, 'customer'] as const;
export type PartyType = (typeof PARTY_TYPES)[number];

/**
 * The permission catalog is fixed in code: only developers can add real capabilities.
 * Organization admins build groups at runtime out of these keys (requirements section 7).
 */
export const PERMISSION_CATALOG = {
  Organization: ['org.view', 'org.update'],
  'Users and groups': [
    'user.view',
    'user.create',
    'user.update',
    'user.deactivate',
    'user.reset_password',
    'group.view',
    'group.manage',
    'permission.assign',
  ],
  'Catalog and pricing': [
    'product.view',
    'product.create',
    'product.update',
    'product.delete',
    'price.update',
    'batch.manage',
    'unit.manage',
    'pricing.manage',
    'discount.manage',
    'review.reply',
  ],
  Warehouses: ['warehouse.view', 'warehouse.manage', 'location.manage'],
  Inventory: ['inventory.view', 'stock.receive', 'stock.adjust', 'stock.transfer'],
  Production: ['production.view', 'bom.manage', 'production.run'],
  Orders: [
    'order.view',
    'order.create',
    'order.approve',
    'order.reject',
    'order.cancel',
    'order.process',
    'order.receive',
  ],
  Shipments: ['shipment.view', 'shipment.create', 'shipment.assign', 'shipment.dispatch', 'shipment.deliver'],
  'Payments and credit': [
    'payment.view',
    'payment.confirm',
    'payment.upload_proof',
    'payment.record',
    'qr.manage',
    'credit.manage',
    'statement.view',
  ],
  Returns: ['return.request', 'return.view', 'return.decide', 'return.receive'],
  Approvals: ['approval.manage_rules', 'approval.decide'],
  Other: [
    'chat.use',
    'dashboard.view',
    'report.view',
    'report.export',
    'audit.view',
    'file.upload',
  ],
} as const;

type OrgPermission = (typeof PERMISSION_CATALOG)[keyof typeof PERMISSION_CATALOG][number];

/** Every key organization admins can put in a group. */
export const ORG_PERMISSIONS = Object.values(PERMISSION_CATALOG).flat();

/** Only the platform super admin holds these. They can never be put in an organization group. */
export const PLATFORM_PERMISSIONS = [
  'platform.organization.view',
  'platform.organization.review',
  'platform.organization.suspend',
  'platform.user.lock',
  'platform.dashboard.view',
  'platform.audit.view',
  'audit.view',
  'platform.category.manage',
  'platform.reference.manage',
  'platform.review.moderate',
] as const;

/** Customers have no groups, they get a fixed set. */
export const CUSTOMER_ONLY_PERMISSIONS = ['review.write', 'cart.manage', 'address.manage'] as const;

export const CUSTOMER_PERMISSIONS = [
  'order.view',
  'order.create',
  'order.cancel',
  'order.receive',
  'payment.view',
  'payment.upload_proof',
  'return.request',
  'return.view',
  'chat.use',
  'file.upload',
  ...CUSTOMER_ONLY_PERMISSIONS,
] as const;

export const ALL_PERMISSIONS = [
  ...ORG_PERMISSIONS,
  ...PLATFORM_PERMISSIONS,
  ...CUSTOMER_ONLY_PERMISSIONS,
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const permissionSchema = z.enum(ALL_PERMISSIONS);

/** What a group editor may assign. Platform and customer-only keys are refused. */
export const groupPermissionSchema = z.enum(ORG_PERMISSIONS as [OrgPermission, ...OrgPermission[]]);

export const isPermission = (value: string): value is Permission =>
  (ALL_PERMISSIONS as readonly string[]).includes(value);
