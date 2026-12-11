import { pool } from '../../../db/postgres.js';
import { camelizeRows } from '../../../utils/camel.js';

/** Inventory repository: raw SQL data access for stock domain. */
export const inventoryRepository = {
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
      WHERE $1::boolean OR EXISTS (
        SELECT 1 FROM products p WHERE p.id = sb.product_id AND p.organization_id = $2
      )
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

  async listStockBalances(orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT sb.* FROM stock_balances sb
       WHERE $1::boolean OR EXISTS (
         SELECT 1 FROM products p WHERE p.id = sb.product_id AND p.organization_id = $2
       )
       ORDER BY sb.product_id`,
      [platformAdmin, orgId],
    );
    return camelizeRows(result.rows);
  },
};