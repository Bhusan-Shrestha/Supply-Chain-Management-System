/** Every permission an organization admin can hold or hand out. The first admin of a new organization gets all of them. */
export const ORGANIZATION_PERMISSIONS = [
  'org.view', 'org.update',
  'product.view', 'product.create', 'product.update', 'product.delete', 'batch.manage', 'review.reply',
  'inventory.view', 'stock.adjust', 'production.view', 'bom.manage', 'production.run',
  'order.view', 'order.create', 'order.approve', 'order.reject', 'order.cancel',
  'order.process', 'order.receive',
  'shipment.view', 'shipment.create', 'shipment.assign', 'shipment.dispatch', 'shipment.deliver',
  'return.request', 'return.view', 'return.decide', 'dashboard.view', 'report.view', 'report.export', 'audit.view',
  'notification.view',
  'address.manage', 'review.write',
];

const organizationPermissions = new Set<string>(ORGANIZATION_PERMISSIONS);

export function isPermissionAssignable(_targetKind: string, permission: string): boolean {
  return organizationPermissions.has(permission);
}