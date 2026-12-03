import { pool } from '../../../db/postgres.js';
import { camelizeRows } from '../../../utils/camel.js';

/** Inventory repository: raw SQL data access for stock and warehouse domain. */
export const inventoryRepository = {
  async listWarehouses(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT * FROM warehouses WHERE $1::boolean OR organization_id = $2 ORDER BY name`,
      [platformAdmin, orgId],
    );
    return camelizeRows(result.rows);
  },

  async getWarehouse(id: string, orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT * FROM warehouses WHERE id = $1 AND ($2::boolean OR organization_id = $3)`,
      [id, platformAdmin, orgId],
    );
    return result.rows.length ? camelizeRows(result.rows)[0] : null;
  },

  async createWarehouse(id: string, orgId: string | null, input: Record<string, unknown>) {
    if (!orgId) {
      throw Object.assign(new Error('Organization scope is required to create a warehouse'), {
        statusCode: 403, isOperational: true,
      });
    }
    await pool.query(
      `INSERT INTO warehouses (id, organization_id, name, code, location, capacity, active)
       VALUES ($1, $2, $3, $4, $5, $6, true)`,
      [id, orgId, input.name, input.code, input.location ?? null, input.capacity ?? null],
    );
    return { id, name: input.name, code: input.code, location: input.location,
      capacity: input.capacity, active: true };
  },

  async listStockMovements(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT * FROM stock_movements
       WHERE $1::boolean OR organization_id = $2
       ORDER BY created_at DESC LIMIT 100`,
      [platformAdmin, orgId],
    );
    return camelizeRows(result.rows);
  },

  async getInventorySummary(orgId: string | null, platformAdmin: boolean) {
    const balances = await pool.query<{
      product_count: string;
      total_on_hand: string;
      total_reserved: string;
      total_available: string;
    }>(`
      SELECT
        COUNT(DISTINCT sb.product_id) as product_count,
        COALESCE(SUM(sb.on_hand), 0) as total_on_hand,
        COALESCE(SUM(sb.reserved), 0) as total_reserved,
        COALESCE(SUM(sb.available), 0) as total_available
      FROM stock_balances sb
      JOIN warehouses w ON w.id = sb.warehouse_id
      WHERE $1::boolean OR w.organization_id = $2
    `, [platformAdmin, orgId]);
    const row = balances.rows[0];
    if (!row) throw new Error('Inventory summary query returned no rows');
    return {
      productCount: Number(row.product_count),
      totalOnHand: Number(row.total_on_hand),
      totalReserved: Number(row.total_reserved),
      totalAvailable: Number(row.total_available),
    };
  },
};
