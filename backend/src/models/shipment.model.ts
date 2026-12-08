// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const shipmentModel = {
  /** List shipments. */
  async listShipments(orgId: string | null, userId: string, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT s.* FROM shipments s
       JOIN orders o ON o.id = s.order_id
       WHERE $3::boolean OR
         ($1::uuid IS NOT NULL AND (
           o.seller_organization_id = $1 OR o.buyer_organization_id = $1
         )) OR o.created_by = $2
       ORDER BY s.created_at DESC`,
      [orgId, userId, platformAdmin],
    );
    const rows = camelizeRows(result.rows);
    return { data: rows, items: rows, meta: { total: rows.length, page: 1, limit: rows.length } };
  },

  /** Create a shipment. */
  async createShipment(id: string, orderId: string, orgId: string | null, userId: string) {
    const result = await pool.query(
      `INSERT INTO shipments (id, order_id, status, created_at)
       SELECT $1, o.id, 'pending', NOW()
       FROM orders o
       WHERE o.id = $2 AND o.status = 'Processing' AND (
         ($3::uuid IS NOT NULL AND (
           o.seller_organization_id = $3 OR o.buyer_organization_id = $3
         )) OR o.created_by = $4
       )
       RETURNING id`,
      [id, orderId, orgId, userId],
    );
    if (!result.rows.length) return null;
    return { id, orderId, status: 'pending' };
  },

  /** Get one shipment. */
  async getShipment(id: string, orgId: string | null, userId: string, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT s.* FROM shipments s
       JOIN orders o ON o.id = s.order_id
       WHERE s.id = $1 AND (
         $4::boolean OR
         ($2::uuid IS NOT NULL AND (
           o.seller_organization_id = $2 OR o.buyer_organization_id = $2
         )) OR o.created_by = $3
       )`,
      [id, orgId, userId, platformAdmin],
    );
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Assign a carrier. */
  async assignShipment(id: string, carrier: string, orgId: string | null, userId: string) {
    const result = await pool.query(
      `UPDATE shipments s SET carrier = $1, status = 'assigned', assigned_at = NOW()
       FROM orders o
       WHERE s.id = $2 AND o.id = s.order_id AND s.status = 'pending'
         AND (($3::uuid IS NOT NULL AND (
             o.seller_organization_id = $3 OR o.buyer_organization_id = $3
           )) OR o.created_by = $4)
       RETURNING s.id`,
      [carrier, id, orgId, userId],
    );
    if (!result.rows.length) return null;
    return { id, status: 'assigned', carrier };
  },

  /** Dispatch with tracking number. */
  async dispatchShipment(id: string, trackingNumber: string, orgId: string | null, userId: string) {
    const result = await pool.query(
      `UPDATE shipments s SET tracking_number = $1, status = 'dispatched', dispatched_at = NOW()
       FROM orders o
       WHERE s.id = $2 AND o.id = s.order_id AND s.status = 'assigned'
         AND (($3::uuid IS NOT NULL AND (
             o.seller_organization_id = $3 OR o.buyer_organization_id = $3
           )) OR o.created_by = $4)
       RETURNING s.id`,
      [trackingNumber, id, orgId, userId],
    );
    if (!result.rows.length) return null;
    return { id, status: 'dispatched', trackingNumber };
  },

  /** Deliver. */
  async deliverShipment(id: string, orgId: string | null, userId: string) {
    const result = await pool.query(
      `UPDATE shipments s SET status = 'delivered', delivered_at = NOW()
       FROM orders o
       WHERE s.id = $1 AND o.id = s.order_id AND s.status = 'dispatched'
         AND (($2::uuid IS NOT NULL AND (
             o.seller_organization_id = $2 OR o.buyer_organization_id = $2
           )) OR o.created_by = $3)
       RETURNING s.id`,
      [id, orgId, userId],
    );
    if (!result.rows.length) return null;
    return { id, status: 'delivered' };
  },

  /** Return to sender (delivered -> returned). */
  async returnShipment(id: string, reason: string, orgId: string | null, userId: string) {
    const result = await pool.query(
      `UPDATE shipments s SET status = 'returned', return_reason = $1, updated_at = NOW()
       FROM orders o
       WHERE s.id = $2 AND o.id = s.order_id AND s.status = 'delivered'
         AND (($3::uuid IS NOT NULL AND (
             o.seller_organization_id = $3 OR o.buyer_organization_id = $3
           )) OR o.created_by = $4)
       RETURNING s.id`,
      [reason, id, orgId, userId],
    );
    if (!result.rows.length) return null;
    return { id, status: 'returned', reason };
  },
};