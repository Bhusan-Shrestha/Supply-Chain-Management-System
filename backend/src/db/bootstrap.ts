import { readFile, readdir } from 'node:fs/promises';
import { pool } from './postgres.js';
import { hashPassword } from '../utils/crypto.js';
import { config } from '../config/index.js';

const migrationLockId = 734923846;

const organizationAdminPermissions = [
  'org.view', 'org.update', 'user.view', 'user.create', 'user.update', 'user.deactivate',
  'user.reset_password', 'group.view', 'group.manage', 'permission.assign', 'product.view',
  'product.create', 'product.update', 'product.delete', 'price.update', 'batch.manage',
  'pricing.manage', 'discount.manage', 'review.reply', 'warehouse.view',
  'warehouse.manage', 'location.manage', 'inventory.view', 'stock.receive', 'stock.adjust',
  'stock.transfer', 'production.view', 'bom.manage', 'production.run', 'order.view',
  'order.create', 'order.approve', 'order.reject', 'order.cancel', 'order.process',
  'order.receive', 'shipment.view', 'shipment.create', 'shipment.assign', 'shipment.dispatch',
  'shipment.deliver', 'credit.manage', 'statement.view', 'return.request', 'return.view', 'return.decide',
  'return.receive', 'approval.manage_rules', 'approval.decide', 'dashboard.view',
  'report.view', 'report.export', 'audit.view',
];

const demoOrganizations = [
  {
    key: 'manufacturer',
    name: 'Himalayan Foods Pvt. Ltd.',
    type: 'manufacturer',
    panVat: 'SCMS-TEST-MANUFACTURER',
  },
  {
    key: 'wholesaler',
    name: 'Kathmandu Wholesale Hub',
    type: 'wholesaler',
    panVat: 'SCMS-TEST-WHOLESALER',
  },
  {
    key: 'retailer',
    name: 'Valley Retail Mart',
    type: 'retailer',
    panVat: 'SCMS-TEST-RETAILER',
  },
] as const;

const demoUsers = [
  {
    name: 'Anita Gurung',
    email: 'platform@scms.test',
    kind: 'platform_admin',
    organizationKey: null,
    permissions: [
      // Platform-specific permissions
      'platform.organization.view',
      'platform.organization.review',
      'platform.organization.suspend',
      'platform.user.lock',
      'platform.dashboard.view',
      'platform.audit.view',
      'platform.category.manage',
      'platform.reference.manage',
      'platform.review.moderate',
      // Organization permissions (platform admin should have all org permissions)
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
    ],
  },
  {
    name: 'Binod Thapa',
    email: 'manufacturer@scms.test',
    kind: 'org_admin',
    organizationKey: 'manufacturer',
    permissions: organizationAdminPermissions,
  },
  {
    name: 'Rajesh Maharjan',
    email: 'wholesaler@scms.test',
    kind: 'org_admin',
    organizationKey: 'wholesaler',
    permissions: organizationAdminPermissions,
  },
  {
    name: 'Sunita Karki',
    email: 'retailer@scms.test',
    kind: 'member',
    organizationKey: 'retailer',
    permissions: [
      'product.view',
      'inventory.view',
      'order.view',
      'order.create',
      'order.receive',
      'dashboard.view',
    ],
  },
  {
    name: 'Sita Sharma',
    email: 'customer@scms.test',
    kind: 'customer',
    organizationKey: null,
    permissions: [
      'order.view',
      'order.create',
      'order.cancel',
      'order.receive',
      'return.request',
      'return.view',
      'review.write',
      'cart.manage',
      'address.manage',
      'notification.view',
      'dashboard.view',
    ],
  },
] as const;

export async function initializeDatabase(): Promise<void> {
  await runMigrations();

  if (config.NODE_ENV === 'development' && config.SEED_DEMO_USERS === 'true') {
    const demoPassword = config.DEMO_USER_PASSWORD;
    if (!demoPassword) throw new Error('DEMO_USER_PASSWORD is required to seed demo users');
    await seedDemoUsers(demoPassword);
  }
}

async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  let locked = false;

  try {
    await client.query('SELECT pg_advisory_lock($1)', [migrationLockId]);
    locked = true;
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const directory = new URL('../../migrations/', import.meta.url);
    const filenames = (await readdir(directory))
      .filter((filename) => /^\d+_.+\.sql$/.test(filename))
      .sort();

    for (const filename of filenames) {
      const applied = await client.query(
        'SELECT 1 FROM schema_migrations WHERE filename = $1',
        [filename],
      );
      if (applied.rowCount) continue;

      const migration = await readFile(new URL(filename, directory), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(migration);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    if (locked) await client.query('SELECT pg_advisory_unlock($1)', [migrationLockId]);
    client.release();
  }
}

async function seedDemoUsers(demoPassword: string): Promise<void> {
  const passwordHash = await hashPassword(demoPassword);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const organizationIds = new Map<string, string>();

    for (const organization of demoOrganizations) {
      await client.query(
        `INSERT INTO organizations (name, type, pan_vat, status)
         VALUES ($1, $2, $3, 'approved')
         ON CONFLICT (pan_vat) DO NOTHING`,
        [organization.name, organization.type, organization.panVat],
      );
      const result = await client.query<{ id: string }>(
        'SELECT id FROM organizations WHERE pan_vat = $1',
        [organization.panVat],
      );
      const id = result.rows[0]?.id;
      if (!id) throw new Error(`Failed to load demo organization: ${organization.key}`);
      organizationIds.set(organization.key, id);
    }

    for (const user of demoUsers) {
      const organizationId = user.organizationKey
        ? organizationIds.get(user.organizationKey)
        : null;
      if (user.organizationKey && !organizationId) {
        throw new Error(`Missing demo organization: ${user.organizationKey}`);
      }

      await client.query(
        `INSERT INTO users (
           name, email, password_hash, kind, organization_id, permissions,
           approved, verified, active
         )
         VALUES ($1, $2, $3, $4, $5, $6, true, true, true)
         ON CONFLICT (email) DO NOTHING`,
        [
          user.name,
          user.email,
          passwordHash,
          user.kind,
          organizationId,
          JSON.stringify(user.permissions),
        ],
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
