const organizationPermissions = new Set([
  'org.view', 'org.update',
  'user.view', 'user.create', 'user.update', 'user.deactivate', 'user.reset_password',
  'group.view', 'group.manage', 'permission.assign',
  'product.view', 'product.create', 'product.update', 'product.delete', 'price.update',
  'batch.manage', 'pricing.manage', 'discount.manage', 'review.reply',
  'warehouse.view', 'warehouse.manage', 'location.manage',
  'inventory.view', 'stock.receive', 'stock.adjust', 'stock.transfer',
  'production.view', 'bom.manage', 'production.run',
  'order.view', 'order.create', 'order.approve', 'order.reject', 'order.cancel',
  'order.process', 'order.receive',
  'shipment.view', 'shipment.create', 'shipment.assign', 'shipment.dispatch', 'shipment.deliver',
  'credit.manage', 'statement.view',
  'return.request', 'return.view', 'return.decide', 'return.receive',
  'approval.manage_rules', 'approval.decide',
  'dashboard.view', 'report.view', 'report.export', 'audit.view',
  'notification.view',
]);

const customerPermissions = new Set([
  'order.view', 'order.create', 'order.cancel', 'order.receive',
  'return.request', 'return.view', 'review.write', 'cart.manage', 'address.manage',
  'dashboard.view',
]);

const platformPermissions = new Set([
  ...organizationPermissions,
  ...customerPermissions,
  'platform.organization.view', 'platform.organization.review', 'platform.organization.suspend',
  'platform.user.lock', 'platform.dashboard.view', 'platform.audit.view',
  'platform.category.manage', 'platform.reference.manage', 'platform.review.moderate',
]);

export function isPermissionAssignable(targetKind: string, permission: string): boolean {
  if (targetKind === 'customer') return customerPermissions.has(permission);
  if (targetKind === 'platform_admin') return platformPermissions.has(permission);
  return organizationPermissions.has(permission);
}
