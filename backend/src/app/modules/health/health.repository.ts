import { pool } from '../../../db/postgres.js';

/** Health repository: database connectivity checks. */
export const healthRepository = {
  async checkDatabase(): Promise<void> {
    await pool.query(`SELECT 1`);
  },
};
