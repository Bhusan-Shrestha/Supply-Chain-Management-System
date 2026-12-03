import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';

export const orderStatusHistoryModel = {
  /** Record an order status transition. */
  async record(id: string, orderId: string, fromStatus: string, toStatus: string,
    actor: string, actorId: string, actorName: string, reason: string | null) {
    await pool.query(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, orderId, fromStatus, toStatus, actor, actorId, actorName, reason],
    );
  },

  /** List status history for an order. */
  async listForOrder(orderId: string) {
    const result = await pool.query(
      `SELECT * FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC`,
      [orderId],
    );
    return camelizeRows(result.rows);
  },
};
