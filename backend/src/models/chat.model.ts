import { randomUUID } from 'node:crypto';
import { pool } from '../db/postgres.js';
import { getMongo } from '../db/mongo.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

/** A product this user's organization ($2) owns or is allowed to buy. */
const CAN_SHARE = `(p.organization_id = $2 OR (p.active AND o.verified AND EXISTS (
  SELECT 1 FROM organizations buyer
  JOIN trade_rules tr ON tr.buyer_organization_type = buyer.type AND tr.seller_organization_type = o.type AND tr.allowed
  WHERE buyer.id = $2)))`;

const PRODUCT_COLUMNS = `p.id, p.sku, p.name, p.unit, p.price, p.moq, p.description, p.item_type,
  p.manufacturing_date::text AS manufacturing_date, p.expiry_date::text AS expiry_date,
  o.name AS organization_name, o.type AS organization_type`;

/** Messages live in MongoDB; people and products stay in PostgreSQL. */
interface ChatMessage {
  _id: string;
  senderId: string;
  recipientId: string;
  body: string;
  productId: string | null;
  createdAt: Date;
  readAt: Date | null;
}
const messages = () => getMongo().collection<ChatMessage>('messages');
const toMessage = ({ _id, senderId, body, productId, createdAt }: ChatMessage) => ({ id: _id, senderId, body, productId, createdAt });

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
    const threads = await messages().aggregate<{ _id: string; body: string; productId: string | null; createdAt: Date; unread: number }>([
      { $match: { $or: [{ senderId: userId }, { recipientId: userId }] } },
      { $sort: { createdAt: -1 } },
      { $group: {
        _id: { $cond: [{ $eq: ['$senderId', userId] }, '$recipientId', '$senderId'] },
        body: { $first: '$body' },
        productId: { $first: '$productId' },
        createdAt: { $first: '$createdAt' },
        unread: { $sum: { $cond: [{ $and: [{ $eq: ['$recipientId', userId] }, { $eq: ['$readAt', null] }] }, 1, 0] } },
      } },
      { $sort: { createdAt: -1 } },
    ]).toArray();
    if (!threads.length) return [];

    const result = await pool.query(
      `SELECT u.id, u.name, o.name AS organization_name, o.type AS organization_type
       FROM users u LEFT JOIN organizations o ON o.id = u.organization_id WHERE u.id = ANY($1::uuid[])`,
      [threads.map((t) => t._id)],
    );
    const people = new Map(camelizeRows(result.rows).map((p) => [p.id as string, p]));
    return threads.flatMap(({ _id, ...last }) => {
      const person = people.get(_id);
      return person ? [{ ...person, ...last }] : [];
    });
  },

  /** The latest 200 messages with one person, oldest first. Opening them marks theirs as read. */
  async listMessages(userId: string, peerId: string) {
    await messages().updateMany({ senderId: peerId, recipientId: userId, readAt: null }, { $set: { readAt: new Date() } });
    const latest = await messages()
      .find({ $or: [{ senderId: userId, recipientId: peerId }, { senderId: peerId, recipientId: userId }] })
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();
    return latest.reverse().map(toMessage);
  },

  /** Null when either side is closed or unverified, so nothing can be sent to or from them. */
  async send(senderId: string, recipientId: string, body: string, productId: string | null) {
    const allowed = await pool.query(
      `SELECT 1 FROM users s, users r
       WHERE s.id = $1 AND r.id = $2 AND s.id <> r.id AND s.active AND r.active AND r.verified`,
      [senderId, recipientId],
    );
    if (!allowed.rowCount) return null;
    const message: ChatMessage = { _id: randomUUID(), senderId, recipientId, body, productId, createdAt: new Date(), readAt: null };
    await messages().insertOne(message);
    return toMessage(message);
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
    const shared = await messages().findOne({ productId, $or: [{ senderId: userId }, { recipientId: userId }] }, { projection: { _id: 1 } });
    const result = await pool.query(
      `SELECT ${PRODUCT_COLUMNS}, p.organization_id = $2 AS mine, ${CAN_SHARE} AS available
       FROM products p JOIN organizations o ON o.id = p.organization_id
       WHERE p.id = $1 AND ($3 OR ${CAN_SHARE})`,
      [productId, orgId, shared !== null],
    );
    return result.rows[0] ? camelizeKeys(result.rows[0]) : null;
  },
};
