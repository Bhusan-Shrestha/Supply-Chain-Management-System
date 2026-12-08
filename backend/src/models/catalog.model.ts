// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';

export const catalogModel = {
  /** List products with optional org scope, search, pagination. */
  async listProducts(userKind: string, orgId: string | null, search: string, limit: number, offset: number) {
    let queryStr = `SELECT * FROM products`;
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (userKind !== 'platform_admin' && orgId) {
      conditions.push(`organization_id = $${params.length + 1}`);
      params.push(orgId);
    }
    if (search) {
      conditions.push(`(name ILIKE $${params.length + 1} OR sku ILIKE $${params.length + 1})`);
      params.push(`%${search}%`);
    }
    if (conditions.length) queryStr += ` WHERE ` + conditions.join(' AND ');
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';

    // Total count of all matching rows (not just the rows returned on this page).
    const countResult = await pool.query<{ total: string }>(`SELECT COUNT(*) AS total FROM products${where}`, params);
    const total = Number(countResult.rows[0]?.total ?? '0');

    queryStr = `SELECT * FROM products${where} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);
    const result = await pool.query(queryStr, params);
    return {
      data: camelizeRows(result.rows),
      meta: { total, page: Math.floor(offset / limit) + 1, limit },
    };
  },

  /** Get one product by id. */
  async getProduct(id: string) {
    const result = await pool.query(`SELECT * FROM products WHERE id = $1`, [id]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Create a product. */
  async createProduct(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO products (id, organization_id, category_id, sku, name, description, unit, price, vat_applicable, moq, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [id, orgId, input.categoryId, input.sku, input.name, input.description ?? null,
        input.unit, input.price, input.vatApplicable, input.moq, input.active],
    );
    return { id, ...input };
  },

  /** Update a product (scoped to org). */
  async updateProduct(id: string, orgId: string | null, input: Record<string, unknown>) {
    const fields = Object.entries(input)
      .map(([k], i) => `${k} = $${i + 2}`)
      .join(', ');
    await pool.query(
      `UPDATE products SET ${fields} WHERE id = $1 AND organization_id = $${Object.entries(input).length + 2}`,
      [id, ...Object.values(input), orgId],
    );
    return { id, ...input };
  },

  /** Delete a product (scoped to org). */
  async deleteProduct(id: string, orgId: string | null) {
    await pool.query(`DELETE FROM products WHERE id = $1 AND organization_id = $2`, [id, orgId]);
  },

  /** List categories. */
  async listCategories() {
    const result = await pool.query(`SELECT id, name, description, active, created_at FROM categories ORDER BY name`);
    const rows = camelizeRows(result.rows);
    return { data: rows, items: rows, meta: { total: rows.length, page: 1, limit: rows.length } };
  },

  /** Create a category. */
  async createCategory(id: string, name: string, description: string | null, active: boolean) {
    await pool.query(`INSERT INTO categories (id, name, description, active) VALUES ($1, $2, $3, $4)`,
      [id, name, description, active]);
    return { id, name, description, active };
  },

  /** List batches. */
  async listBatches(userKind: string, orgId: string | null) {
    const isPlatformAdmin = userKind === 'platform_admin';
    const result = await pool.query(
      `SELECT b.id, b.product_id, p.name AS product_name, b.batch_number, b.initial_quantity,
              b.current_quantity AS remaining_quantity, b.expiry_date, b.created_at
       FROM batches b
       JOIN products p ON p.id = b.product_id AND p.organization_id = b.organization_id
       ${isPlatformAdmin ? '' : 'WHERE b.organization_id IS NOT DISTINCT FROM $1'}
       ORDER BY b.created_at DESC`,
      isPlatformAdmin ? [] : [orgId],
    );
    return camelizeRows(result.rows);
  },

  /** Create a batch. */
  async createBatch(id: string, orgId: string | null, input: Record<string, unknown>) {
    const result = await pool.query(
      `INSERT INTO batches (id, organization_id, product_id, batch_number, manufacturing_date, expiry_date, initial_quantity, current_quantity)
       SELECT $1, $2, p.id, $4, $5, $6, $7, $7
       FROM products p
       WHERE p.id = $3 AND p.organization_id IS NOT DISTINCT FROM $2
       RETURNING id`,
      [id, orgId, input.productId, input.batchNumber, input.manufacturingDate ?? null,
        input.expiryDate ?? null, input.initialQuantity],
    );
    if (result.rowCount === 0) {
      throw Object.assign(new Error('Product not found in this organization'), {
        statusCode: 404,
        isOperational: true,
      });
    }
    return { id, productId: input.productId, batchNumber: input.batchNumber,
      initialQuantity: input.initialQuantity, currentQuantity: input.initialQuantity };
  },

  /** List price tiers. */
  async listPriceTiers(userKind: string, orgId: string | null) {
    const isPlatformAdmin = userKind === 'platform_admin';
    const result = await pool.query(
      `SELECT * FROM price_tiers ${isPlatformAdmin ? '' : 'WHERE organization_id IS NOT DISTINCT FROM $1'} ORDER BY min_quantity`,
      isPlatformAdmin ? [] : [orgId],
    );
    return camelizeRows(result.rows);
  },

  /** Create a price tier. */
  async createPriceTier(id: string, orgId: string | null, input: Record<string, unknown>) {
    const result = await pool.query(
      `INSERT INTO price_tiers (id, organization_id, product_id, min_quantity, unit_price, active)
       SELECT $1, $2, p.id, $4, $5, true
       FROM products p
       WHERE p.id = $3 AND p.organization_id IS NOT DISTINCT FROM $2
       RETURNING id`,
      [id, orgId, input.productId, input.minQuantity, input.unitPrice],
    );
    if (result.rowCount === 0) {
      throw Object.assign(new Error('Product not found in this organization'), {
        statusCode: 404,
        isOperational: true,
      });
    }
    return { id, productId: input.productId, minQuantity: input.minQuantity,
      unitPrice: input.unitPrice, active: true };
  },

  /** List unit conversions. */
  async listUnitConversions() {
    const result = await pool.query(`SELECT * FROM unit_conversions ORDER BY from_unit, to_unit`);
    const rows = camelizeRows(result.rows);
    return { data: rows, items: rows, meta: { total: rows.length, page: 1, limit: rows.length } };
  },

  /** Create a unit conversion. */
  async createUnitConversion(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO unit_conversions (id, organization_id, from_unit, to_unit, factor, active)
       VALUES ($1, $2, $3, $4, $5, true)`,
      [id, orgId, input.fromUnit, input.toUnit, input.factor],
    );
    return { id, fromUnit: input.fromUnit, toUnit: input.toUnit, factor: input.factor, active: true };
  },

  /** Convert quantity between units. */
  async convertQuantity(orgId: string | null, fromUnit: string, toUnit: string, quantity: number) {
    const result = await pool.query(
      `SELECT * FROM unit_conversions WHERE organization_id = $1 AND from_unit = $2 AND to_unit = $3 AND active = true`,
      [orgId, fromUnit, toUnit],
    );
    if (result.rows.length === 0) throw Object.assign(new Error('Conversion not found'), { statusCode: 404, isOperational: true });
    const row = result.rows[0];
    return { convertedQuantity: quantity * row.factor, factor: row.factor };
  },

  /** Get price for quantity with tier pricing. */
  async priceForQuantity(orgId: string | null, productId: string, quantity: number) {
    const product = await pool.query(`SELECT * FROM products WHERE id = $1`, [productId]);
    if (product.rows.length === 0) throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    const p = product.rows[0];
    if (p.organization_id !== orgId) throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });

    const tiers = await pool.query(
      `SELECT * FROM price_tiers
       WHERE product_id = $1 AND organization_id = $2 AND active = true
       ORDER BY min_quantity DESC`,
      [productId, p.organization_id],
    );
    let tierApplied: { min_quantity: number; unit_price: string } | null = null;
    for (const t of tiers.rows) {
      if (quantity >= t.min_quantity) { tierApplied = t; break; }
    }

    const unitPrice = tierApplied ? tierApplied.unit_price : p.price;
    const lineTotalCents = Math.round(Number(unitPrice) * 100) * quantity;

    return {
      unitPrice,
      lineTotal: (lineTotalCents / 100).toFixed(2),
      tierApplied: tierApplied ? tierApplied.min_quantity : null,
    };
  },

  /** Trace a batch. */
  async traceBatch(batchId: string, orgId: string | null, userKind: string) {
    const batch = await pool.query(`SELECT * FROM batches WHERE id = $1`, [batchId]);
    if (batch.rows.length === 0) throw Object.assign(new Error('Batch not found'), { statusCode: 404, isOperational: true });
    const b = batch.rows[0];
    if (userKind !== 'platform_admin' && b.organization_id !== orgId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }

    const product = await pool.query(`SELECT * FROM products WHERE id = $1`, [b.product_id]);
    const movements = await pool.query(
      `SELECT * FROM stock_movements WHERE batch_id = $1 ORDER BY created_at DESC`,
      [batchId],
    );
    return {
      batch: camelizeKeys(b),
      product: product.rows.length ? camelizeKeys(product.rows[0]) : null,
      movements: camelizeRows(movements.rows),
    };
  },
};

