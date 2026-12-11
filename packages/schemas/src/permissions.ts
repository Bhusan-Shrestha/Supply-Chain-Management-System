import { z } from 'zod';

export const ROLE_KINDS = ['manufacturer', 'wholesaler', 'retailer'] as const;
export type RoleKind = (typeof ROLE_KINDS)[number];

export const ORG_TYPES = ['manufacturer', 'wholesaler', 'retailer'] as const;
export type OrgType = (typeof ORG_TYPES)[number];

/**
 * The permission catalog is fixed in code: only developers can add real capabilities.
 * Organization admins assign these keys to users at runtime.
 */
export const PERMISSION_CATALOG = {
  Organization: ['org.view', 'org.update'],
  'Catalog and pricing': [
    'product.view',
    'product.create',
    'product.update',
    'product.delete',
    'batch.manage',
    'review.reply',
  ],
  Inventory: ['inventory.view', 'stock.adjust'],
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
  Returns: ['return.request', 'return.view', 'return.decide'],
  Other: [
    'dashboard.view',
    'report.view',
    'report.export',
    'audit.view',
    'notification.view',
    'address.manage',
    'review.write',
  ],
} as const;

/** Every permission an organization admin can assign. */
export const ORG_PERMISSIONS = Object.values(PERMISSION_CATALOG).flat();

/** All permissions available in the system. */
export const ALL_PERMISSIONS = [...ORG_PERMISSIONS] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const isPermission = (value: string): value is Permission =>
  (ALL_PERMISSIONS as readonly string[]).includes(value);