// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const referenceModel = {
  /** List provinces. */
  async listProvinces() {
    const result = await pool.query(`SELECT id, name, code FROM reference_provinces ORDER BY name`);
    return camelizeRows(result.rows);
  },

  /** List districts, optionally filtered by province. */
  async listDistricts(province: string | undefined) {
    let queryStr = `SELECT d.id, d.province_id AS province_id, d.name, d.code
                    FROM reference_districts d`;
    const params: unknown[] = [];
    if (province) {
      queryStr += ` JOIN reference_provinces p ON p.id = d.province_id WHERE p.name = $1`;
      params.push(province);
    }
    queryStr += ` ORDER BY d.name`;
    const result = await pool.query(queryStr, params);
    return camelizeRows(result.rows);
  },

  /** List local levels, optionally filtered by district. */
  async listLocalLevels(districtId: string | undefined) {
    let queryStr = `SELECT id, district_id AS districtId, name, code, 'municipality' AS type, 40 AS wardCount FROM reference_local_levels`;
    const params: unknown[] = [];
    if (districtId) {
      queryStr += ` WHERE district_id = $1`;
      params.push(districtId);
    }
    queryStr += ` ORDER BY name`;
    const result = await pool.query(queryStr, params);
    return camelizeRows(result.rows);
  },

  /** Public marketplace products. */
  async listMarketplace() {
    const result = await pool.query(
      `SELECT p.id, p.sku, p.name, p.unit, p.price, p.moq, p.vat_applicable,
               p.organization_id, p.item_type, p.expiry_date,
               o.name AS organization_name, o.type AS organization_type
        FROM products p JOIN organizations o ON p.organization_id = o.id
        WHERE p.active = true AND o.verified = true
        ORDER BY p.created_at DESC LIMIT 500`,
    );
    return camelizeRows(result.rows);
  },

  /** List addresses. */
  async listAddresses(orgId: string | null) {
    const result = await pool.query(`SELECT * FROM addresses WHERE organization_id = $1 ORDER BY created_at DESC`, [orgId]);
    return camelizeRows(result.rows);
  },

  /** Create an address. */
  async createAddress(id: string, orgId: string | null, input: Record<string, unknown>) {
    const result = await pool.query<{ created_at: Date }>(
      `INSERT INTO addresses (id, organization_id, name, type, pan_vat, mobile, address, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       RETURNING created_at`,
      [id, orgId, input.name, input.type, input.panVat, input.mobile, JSON.stringify(input.address ?? {})],
    );
    const createdAt = result.rows[0]?.created_at;
    if (!createdAt) throw new Error('Address insert did not return created_at');
    return {
      id,
      name: input.name,
      type: input.type,
      panVat: input.panVat,
      mobile: input.mobile,
      address: input.address ?? {},
      createdAt: createdAt.toISOString(),
    };
  },

  /** Get one address. */
  async getAddress(id: string, orgId: string | null) {
    const result = await pool.query(`SELECT * FROM addresses WHERE id = $1 AND organization_id = $2`, [id, orgId]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Update an address. */
  async updateAddress(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `UPDATE addresses SET name = $1, type = $2, pan_vat = $3, mobile = $4, address = $5 WHERE id = $6 AND organization_id = $7`,
      [input.name, input.type, input.panVat, input.mobile, JSON.stringify(input.address ?? {}), id, orgId],
    );
    return { id };
  },

  /** Delete an address. */
  async deleteAddress(id: string, orgId: string | null) {
    await pool.query(`DELETE FROM addresses WHERE id = $1 AND organization_id = $2`, [id, orgId]);
  },
};