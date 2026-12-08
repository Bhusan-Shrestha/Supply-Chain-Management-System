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

  /** Record a payment. */
  async recordPayment(id: string, orderId: string, orgId: string | null, userId: string,
    amount: string, paymentMethod: string) {
    const result = await pool.query(
      `INSERT INTO payments (id, order_id, organization_id, amount, payment_method, proof_submitted, proof_verified, created_at)
       SELECT $1, o.id, COALESCE($3::uuid, o.organization_id), $5, $6, false, false, NOW()
       FROM orders o
       WHERE o.id = $2 AND (
         ($3::uuid IS NOT NULL AND o.buyer_organization_id = $3) OR o.created_by = $4
       )
       RETURNING id`,
      [id, orderId, orgId, userId, amount, paymentMethod],
    );
    if (!result.rows.length) return null;
    return { id, orderId, amount, paymentMethod };
  },

  /** List payments for an order. */
  async listPayments(orderId: string, orgId: string | null, userId: string, platformAdmin: boolean) {
    const result = await pool.query(
      `SELECT p.* FROM payments p
       JOIN orders o ON o.id = p.order_id
       WHERE p.order_id = $1 AND (
         $4::boolean OR o.seller_organization_id = $2 OR
         o.buyer_organization_id = $2 OR o.created_by = $3
       )
       ORDER BY p.created_at DESC`,
      [orderId, orgId, userId, platformAdmin],
    );
    return camelizeRows(result.rows);
  },

  /** List proofs visible to the caller's organization. */
  async listPaymentProofs(orgId: string | null, platformAdmin: boolean, search?: string, userId?: string) {
    if (!orgId && !platformAdmin && !userId) return [];
    const result = await pool.query(
      `SELECT pp.id, pp.order_id, o.order_number, pp.proof_image, pp.proof_type, pp.verified,
              pp.verify_reason, pp.verified_by, pp.verified_at, pp.submitted_at AS created_at
       FROM payment_proofs pp
       JOIN orders o ON o.id = pp.order_id
       WHERE ($1::boolean OR (
         ($2::uuid IS NOT NULL AND (
           pp.organization_id = $2 OR o.organization_id = $2 OR
           o.seller_organization_id = $2 OR o.buyer_organization_id = $2
         )) OR ($4::uuid IS NOT NULL AND (pp.submitted_by = $4 OR o.created_by = $4))
       ))
       AND ($3::text IS NULL OR o.order_number ILIKE $3 OR pp.order_id::text ILIKE $3)
       ORDER BY pp.submitted_at DESC
       LIMIT 100`,
      [platformAdmin, orgId, search ? `%${search}%` : null, userId ?? null],
    );
    return camelizeRows(result.rows);
  },

  /** Verify a payment. */
  async verifyPayment(paymentId: string, orderId: string, orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `UPDATE payments p SET proof_verified = true
       FROM orders o
       WHERE p.id = $1 AND p.order_id = $2 AND o.id = p.order_id
         AND ($4::boolean OR ($3::uuid IS NOT NULL AND o.seller_organization_id = $3))
       RETURNING p.id`,
      [paymentId, orderId, orgId, platformAdmin],
    );
    return result.rows.length ? { paymentId, verified: true } : null;
  },

  /** Submit payment proof. */
  async submitPaymentProof(id: string, orderId: string, orgId: string | null, userId: string,
    proofImage: string, proofType: string) {
    const result = await pool.query(
      `INSERT INTO payment_proofs
         (id, order_id, organization_id, payment_id, proof_image, proof_type, submitted_at, verified, submitted_by)
       SELECT $1, o.id, COALESCE($3::uuid, o.organization_id), p.id, $5, $6, NOW(), false, $4
       FROM orders o
       JOIN LATERAL (
         SELECT id FROM payments WHERE order_id = o.id ORDER BY created_at DESC LIMIT 1
       ) p ON true
       WHERE o.id = $2 AND (
         ($3::uuid IS NOT NULL AND o.buyer_organization_id = $3) OR o.created_by = $4
       )
       RETURNING id`,
      [id, orderId, orgId, userId, proofImage, proofType],
    );
    return result.rows.length ? { id, orderId, verified: false } : null;
  },

  /** Verify a payment proof. */
  async verifyPaymentProof(orderId: string, proofId: string, verified: boolean, reason: string | undefined,
    actorId: string, orgId: string | null, platformAdmin: boolean) {
    const result = await pool.query(
      `UPDATE payment_proofs pp
       SET verified = $1, verify_reason = $2, verified_by = $3, verified_at = NOW()
       FROM orders o
       WHERE pp.id = $4 AND pp.order_id = $5 AND o.id = pp.order_id
         AND ($7::boolean OR ($6::uuid IS NOT NULL AND o.seller_organization_id = $6))
       RETURNING pp.id`,
      [verified, reason ?? null, actorId, proofId, orderId, orgId, platformAdmin],
    );
    return result.rows.length ? { id: proofId, verified, verifyReason: reason ?? null } : null;
  },
};

