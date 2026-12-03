import type { OrgType, Permission, RoleKind } from '@scms/schemas';

export const ROLE_LABEL: Record<RoleKind, string> = {
  platform_admin: 'Platform administrator',
  org_admin: 'Organization administrator',
  member: 'Team member',
  customer: 'Customer',
};

export const ORG_TYPE_LABEL: Record<OrgType, string> = {
  manufacturer: 'Manufacturer',
  wholesaler: 'Wholesaler',
  retailer: 'Retailer',
};

export const ORG_TYPE_BLURB: Record<OrgType, string> = {
  manufacturer: 'Makes products. Sells to wholesalers and to other manufacturers.',
  wholesaler: 'Buys in bulk from manufacturers and wholesalers. Supplies retailers.',
  retailer: 'Buys from wholesalers. Sells to customers.',
};

const VERBS: Record<string, string> = {
  view: 'View',
  create: 'Create',
  update: 'Edit',
  delete: 'Delete',
  manage: 'Manage',
  approve: 'Approve',
  reject: 'Reject',
  cancel: 'Cancel',
  process: 'Process',
  receive: 'Receive',
  adjust: 'Adjust',
  transfer: 'Transfer',
  assign: 'Assign',
  dispatch: 'Dispatch',
  deliver: 'Deliver',
  confirm: 'Confirm',
  upload_proof: 'Upload proof for',
  record: 'Record',
  run: 'Run',
  decide: 'Decide on',
  request: 'Request',
  reply: 'Reply to',
  write: 'Write',
  use: 'Use',
  export: 'Export',
  deactivate: 'Deactivate',
  reset_password: 'Reset passwords for',
  manage_rules: 'Manage rules for',
  review: 'Review',
  suspend: 'Suspend',
  lock: 'Lock or unlock',
  moderate: 'Moderate',
};

const NOUNS: Record<string, string> = {
  org: 'the organization',
  user: 'users',
  group: 'groups',
  permission: 'permissions',
  product: 'products',
  price: 'prices',
  batch: 'batches',
  unit: 'units',
  pricing: 'pricing tiers',
  discount: 'discounts',
  review: 'reviews',
  warehouse: 'warehouses',
  location: 'storage locations',
  inventory: 'inventory',
  stock: 'stock',
  production: 'production runs',
  bom: 'bills of materials',
  order: 'orders',
  shipment: 'shipments',
  payment: 'payments',
  qr: 'payment QR codes',
  credit: 'credit terms',
  statement: 'account statements',
  return: 'returns',
  approval: 'approvals',
  chat: 'chat',
  dashboard: 'the dashboard',
  report: 'reports',
  audit: 'the audit log',
  file: 'files',
  cart: 'the cart',
  address: 'addresses',
  organization: 'organizations',
  category: 'categories',
  reference: 'reference data',
};

/** "order.approve" becomes "Approve orders". Used where people read what they are allowed to do. */
export function describePermission(key: Permission): string {
  const parts = key.split('.');
  const platform = parts[0] === 'platform';
  const [noun, ...rest] = platform ? parts.slice(1) : parts;
  const verb = rest.join('_') || (noun === 'organization' ? 'manage' : '');
  const phrase = `${VERBS[verb] ?? verb} ${NOUNS[noun ?? ''] ?? noun ?? ''}`.trim();
  return platform ? `${phrase} (platform)` : phrase;
}
