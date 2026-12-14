/** Every permission an organization admin can hold or hand out. The first admin of a new organization gets all of them. */
export const ORGANIZATION_PERMISSIONS = [
  'org.view', 'org.update',
  'product.view', 'product.create', 'product.update', 'product.delete', 'batch.manage', 'review.reply',
  'inventory.view', 'stock.adjust', 'production.view', 'bom.manage', 'production.run',
  'order.view', 'order.create', 'order.approve', 'order.reject', 'order.cancel',
  'order.process', 'order.receive',
  'shipment.view', 'shipment.create', 'shipment.assign', 'shipment.dispatch', 'shipment.deliver',
  'return.request', 'return.view', 'return.decide', 'dashboard.view', 'report.view', 'report.export',
  'notification.view',
  'address.manage', 'review.write',
];

// Wholesalers do not manufacture. Retailers also sell to no organization (trade rules), so they
// have no catalog, approval, dispatch or return-decision work.
const MAKING = ['production.view', 'bom.manage', 'production.run'];
const SELLING = [
  'product.create', 'product.update', 'product.delete', 'batch.manage', 'review.reply',
  'order.approve', 'order.reject', 'order.process',
  'shipment.create', 'shipment.assign', 'shipment.dispatch', 'return.decide',
];
const NOT_FOR: Record<string, Set<string>> = {
  wholesaler: new Set(MAKING),
  retailer: new Set([...MAKING, ...SELLING]),
};

/** The permissions an account can actually use, given what kind of business it belongs to. */
export function permissionsForOrgType(orgType: string | null | undefined, permissions: string[]): string[] {
  const blocked = NOT_FOR[orgType ?? ''];
  return blocked ? permissions.filter((permission) => !blocked.has(permission)) : permissions;
}
