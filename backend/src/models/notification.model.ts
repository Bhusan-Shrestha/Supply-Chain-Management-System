// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys } from '../utils/camel.js';

export const notificationModel = {
  /** Prepare a file upload. */
  async prepareFile(id: string, orgId: string | null, filename: string, contentType: string) {
    await pool.query(
      `INSERT INTO files (id, organization_id, filename, content_type, status, created_at)
       VALUES ($1, $2, $3, $4, 'pending', NOW())`,
      [id, orgId, filename, contentType],
    );
    return { id, filename, uploadUrl: `/api/v1/files/${id}/upload`, status: 'pending' };
  },

  /** Verify a file. */
  async verifyFile(id: string, orgId: string | null) {
    await pool.query(`UPDATE files SET status = 'verified' WHERE id = $1 AND organization_id = $2`, [id, orgId]);
    return { id, verified: true };
  },

  /** Get one file. */
  async getFile(id: string, orgId: string | null) {
    const result = await pool.query(`SELECT * FROM files WHERE id = $1 AND organization_id = $2`, [id, orgId]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },
};

