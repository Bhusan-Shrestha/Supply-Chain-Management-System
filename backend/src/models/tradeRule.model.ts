// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';

export const tradeRuleModel = {
  /** List all trade rules. */
  async list() {
    const result = await pool.query(`SELECT * FROM trade_rules ORDER BY seller_organization_type, buyer_organization_type`);
    return camelizeRows(result.rows);
  },

  /** Create a trade rule. */
  async create(id: string, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO trade_rules (id, seller_organization_type, buyer_organization_type, allowed, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, input.sellerOrganizationType, input.buyerOrganizationType, input.allowed ?? true, input.reason ?? null],
    );
    return { id, ...input };
  },

  /** Update whether a trade rule is allowed. */
  async update(id: string, allowed: boolean) {
    const result = await pool.query(
      `UPDATE trade_rules SET allowed = $2 WHERE id = $1 RETURNING *`,
      [id, allowed],
    );
    return result.rows.length ? camelizeRows(result.rows)[0] : null;
  },

  /** Check if trade is allowed between two organization types. */
  async check(sellerType: string, buyerType: string) {
    const result = await pool.query(
      `SELECT allowed, reason FROM trade_rules WHERE seller_organization_type = $1 AND buyer_organization_type = $2`,
      [sellerType, buyerType],
    );
    if (result.rows.length === 0) {
      return { allowed: false, reason: 'No trade rule defined for this organization type pair' };
    }
    return { allowed: result.rows[0].allowed, reason: result.rows[0].reason };
  },
};

