// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeRows } from '../utils/camel.js';

/** Only one address of an organization is the default. */
async function clearOtherDefaults(id: string, orgId: string | null, input: Record<string, unknown>) {
  if ((input.address as { isDefault?: unknown } | undefined)?.isDefault !== true) return;
  await pool.query(`UPDATE addresses SET address = address - 'isDefault' WHERE organization_id = $1 AND id <> $2`, [orgId, id]);
}

export const referenceModel = {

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


  /** Products this organization may buy: verified sellers allowed by the trade rules. */
  async listMarketplace(buyerOrgId: string | null) {
    const result = await pool.query(
      `SELECT p.id, p.sku, p.name, p.unit, p.price, p.moq, p.vat_applicable,
               p.organization_id, p.item_type, p.expiry_date,
               o.name AS organization_name, o.type AS organization_type,
               COALESCE(sb.available, 0) AS available,
               COALESCE((SELECT json_agg(json_build_object('minQuantity', pt.min_quantity, 'unitPrice', pt.unit_price) ORDER BY pt.min_quantity)
                         FROM price_tiers pt WHERE pt.product_id = p.id AND pt.active), '[]') AS tiers
        FROM products p
        LEFT JOIN stock_balances sb ON sb.product_id = p.id
        JOIN organizations o ON p.organization_id = o.id
        JOIN organizations buyer ON buyer.id = $1
        JOIN trade_rules tr ON tr.seller_organization_type = o.type
          AND tr.buyer_organization_type = buyer.type AND tr.allowed
        WHERE p.active AND p.listed AND o.verified = true AND o.id <> buyer.id
        ORDER BY p.created_at DESC LIMIT 500`,
      [buyerOrgId],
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
    await clearOtherDefaults(id, orgId, input);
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


  /** Update an address. */
  async updateAddress(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `UPDATE addresses SET name = $1, type = $2, pan_vat = $3, mobile = $4, address = $5 WHERE id = $6 AND organization_id = $7`,
      [input.name, input.type, input.panVat, input.mobile, JSON.stringify(input.address ?? {}), id, orgId],
    );
    await clearOtherDefaults(id, orgId, input);
    return { id };
  },

  /** Delete an address. */
  async deleteAddress(id: string, orgId: string | null) {
    await pool.query(`DELETE FROM addresses WHERE id = $1 AND organization_id = $2`, [id, orgId]);
  },
};