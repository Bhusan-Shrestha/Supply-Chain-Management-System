// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const organizationModel = {
  /** List all organizations with optional verified filter. */
  async list(_verified: boolean | undefined, _userKind: string, orgId: string | null) {
    let queryStr = `
      SELECT id, name, type, pan_vat, mobile, address, verified, created_at
      FROM organizations
      WHERE 1=1
    `;
    const params: unknown[] = [];
    if (_verified !== undefined) {
      queryStr += ` AND verified = $${params.length + 1}`;
      params.push(_verified);
    }
    // Tenant isolation: users only see their own org
    if (orgId) {
      queryStr += ` AND id = $${params.length + 1}`;
      params.push(orgId);
    }
    queryStr += ` ORDER BY created_at DESC`;
    const result = await pool.query(queryStr, params);
    const rows = camelizeRows(result.rows);
    return { data: rows, items: rows, meta: { total: result.rows.length, page: 1, limit: result.rows.length } };
  },

  /** Verified organizations this one may buy from, according to the trade rules. */
  async directory(buyerOrgId: string | null) {
    const result = await pool.query(
      `SELECT s.id, s.name, s.type
       FROM organizations s
       JOIN organizations buyer ON buyer.id = $1
       JOIN trade_rules tr ON tr.seller_organization_type = s.type
         AND tr.buyer_organization_type = buyer.type AND tr.allowed
       WHERE s.verified = true AND s.id <> buyer.id
       ORDER BY s.name`,
      [buyerOrgId],
    );
    return camelizeRows(result.rows);
  },

  /** Get one organization by id. */
  async findById(id: string) {
    const result = await pool.query(
      `SELECT id, name, type, pan_vat, mobile, address, verified, created_at
       FROM organizations WHERE id = $1`,
      [id],
    );
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Check if PAN/VAT is taken. */
  async panVatTaken(panVat: string) {
    const result = await pool.query(`SELECT id FROM organizations WHERE pan_vat = $1`, [panVat]);
    return result.rows.length > 0;
  },

  /** Create an organization. It is verified from the start: sign-up needs a verified email and there is no platform approval step. */
  async create(id: string, name: string, type: string, panVat: string, mobile: string | null, address: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO organizations (id, name, type, pan_vat, mobile, address, verified)
       VALUES ($1, $2, $3, $4, $5, $6, true)`,
      [id, name, type, panVat, mobile, address ?? {}],
    );
  },

  /** Undo a registration that could not finish. */
  async remove(id: string) {
    await pool.query(`DELETE FROM organizations WHERE id = $1`, [id]);
  },

  /** Update organization details. Only provided fields are changed. */
  async update(
    id: string,
    fields: {
      name?: string;
      panVat?: string;
      mobile?: string | null;
      address?: Record<string, unknown> | null;
    },
  ) {
    const sets: string[] = [];
    const params: unknown[] = [];
    let i = 1;
    if (fields.name !== undefined) { sets.push(`name = $${i++}`); params.push(fields.name); }
    if (fields.panVat !== undefined) { sets.push(`pan_vat = $${i++}`); params.push(fields.panVat); }
    if (fields.mobile !== undefined) { sets.push(`mobile = $${i++}`); params.push(fields.mobile); }
    if (fields.address !== undefined) {
      sets.push(`address = $${i++}`);
      params.push(JSON.stringify(fields.address ?? {}));
    }
    if (sets.length === 0) return this.findById(id);
    sets.push(`updated_at = NOW()`);
    params.push(id);
    await pool.query(`UPDATE organizations SET ${sets.join(', ')} WHERE id = $${i}`, params);
    return this.findById(id);
  },
};