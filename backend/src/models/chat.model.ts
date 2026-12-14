import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

/** A product this user's organization ($2) owns or is allowed to buy. */
const CAN_SHARE = `(p.organization_id = $2 OR (p.active AND o.verified AND EXISTS (
  SELECT 1 FROM organizations buyer
  JOIN trade_rules tr ON tr.buyer_organization_type = buyer.type AND tr.seller_organization_type = o.type AND tr.allowed
  WHERE buyer.id = $2)))`;

const PRODUCT_COLUMNS = `p.id, p.sku, p.name, p.unit, p.price, p.moq, p.description, p.item_type,
  p.manufacturing_date::text AS manufacturing_date, p.expiry_date::text AS expiry_date,
  o.name AS organization_name, o.type AS organization_type`;

export const chatModel = {
  /** Everyone who can be messaged. Emails and phone numbers are not exposed. */
  async listPeople(userId: string, search: string) {
    const result = await pool.query(
      `SELECT u.id, u.name, o.name AS organization_name, o.type AS organization_type
       FROM users u LEFT JOIN organizations o ON o.id = u.organization_id
       WHERE u.id <> $1 AND u.active AND u.verified
         AND ($2 = '' OR strpos(lower(u.name), lower($2)) > 0 OR strpos(lower(COALESCE(o.name, '')), lower($2)) > 0)
       ORDER BY o.name, u.name LIMIT 100`,
      [userId, search],
    );
    return camelizeRows(result.rows);
  },

  async listConversations(userId: string) {
    const result = await pool.query(
      `SELECT * FROM (
         SELECT DISTINCT ON (m.peer) m.peer AS id, u.name, o.name AS organization_name, o.type AS organization_type,
           m.body, m.product_id, m.created_at,
           (SELECT COUNT(*)::int FROM messages x WHERE x.sender_id = m.peer AND x.recipient_id = $1 AND x.read_at IS NULL) AS unread
         FROM (SELECT CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END AS peer, body, product_id, created_at
               FROM messages WHERE sender_id = $1 OR recipient_id = $1) m
         JOIN users u ON u.id = m.peer
         LEFT JOIN organizations o ON o.id = u.organization_id
         ORDER BY m.peer, m.created_at DESC
       ) c ORDER BY created_at DESC`,
      [userId],
    );
    return camelizeRows(result.rows);
  },

  /** The latest 200 messages with one person, oldest first. Opening them marks theirs as read. */
  async listMessages(userId: string, peerId: string) {
    await pool.query(
      `UPDATE messages SET read_at = NOW() WHERE sender_id = $2 AND recipient_id = $1 AND read_at IS NULL`,
      [userId, peerId],
    );
    const result = await pool.query(
      `SELECT * FROM (
         SELECT id, sender_id, body, product_id, created_at FROM messages
         WHERE (sender_id = $1 AND recipient_id = $2) OR (sender_id = $2 AND recipient_id = $1)
         ORDER BY created_at DESC LIMIT 200
       ) latest ORDER BY created_at`,
      [userId, peerId],
    );
    return camelizeRows(result.rows);
  },

  /** Null when either side is closed or unverified, so nothing can be sent to or from them. */
  async send(senderId: string, recipientId: string, body: string, productId: string | null) {
    const result = await pool.query(
      `INSERT INTO messages (sender_id, recipient_id, body, product_id)
       SELECT s.id, r.id, $3, $4 FROM users s, users r
       WHERE s.id = $1 AND r.id = $2 AND s.id <> r.id AND s.active AND r.active AND r.verified
       RETURNING id, sender_id, body, product_id, created_at`,
      [senderId, recipientId, body, productId],
    );
    return result.rows[0] ? camelizeKeys(result.rows[0]) : null;
  },

  async canShare(productId: string, orgId: string | null) {
    const result = await pool.query(
      `SELECT 1 FROM products p JOIN organizations o ON o.id = p.organization_id WHERE p.id = $1 AND ${CAN_SHARE}`,
      [productId, orgId],
    );
    return (result.rowCount ?? 0) > 0;
  },

  async searchProducts(orgId: string | null, search: string) {
    const result = await pool.query(
      `SELECT ${PRODUCT_COLUMNS} FROM products p JOIN organizations o ON o.id = p.organization_id
       WHERE ($1 = '' OR strpos(lower(p.name), lower($1)) > 0 OR strpos(lower(p.sku), lower($1)) > 0) AND ${CAN_SHARE}
       ORDER BY p.name LIMIT 30`,
      [search, orgId],
    );
    return camelizeRows(result.rows);
  },

  /** Visible when the user could share it, or someone shared it with them. */
  async getProduct(productId: string, orgId: string | null, userId: string) {
    const result = await pool.query(
      `SELECT ${PRODUCT_COLUMNS}, p.organization_id = $2 AS mine, ${CAN_SHARE} AS available
       FROM products p JOIN organizations o ON o.id = p.organization_id
       WHERE p.id = $1 AND (${CAN_SHARE} OR EXISTS (
         SELECT 1 FROM messages m WHERE m.product_id = p.id AND (m.sender_id = $3 OR m.recipient_id = $3)))`,
      [productId, orgId, userId],
    );
    return result.rows[0] ? camelizeKeys(result.rows[0]) : null;
  },
};
