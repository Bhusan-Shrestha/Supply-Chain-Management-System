// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';

export const tradeRuleModel = {
  /** List all trade rules. */
  async list() {
    const result = await pool.query(`SELECT * FROM trade_rules ORDER BY seller_organization_type, buyer_organization_type`);
    return camelizeRows(result.rows);
  },

};

