// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { deleteObject } from '../utils/minio.js';

const PRODUCT_COLUMNS: Record<string, string> = {
  categoryId: 'category_id',
  sku: 'sku',
  name: 'name',
  description: 'description',
  unit: 'unit',
  price: 'price',
  vatApplicable: 'vat_applicable',
  moq: 'moq',
  active: 'active',
  itemType: 'item_type',
  manufacturingDate: 'manufacturing_date',
  expiryDate: 'expiry_date',
};

interface ProductRow extends Record<string, unknown> {
  id: string;
  organizationId: string;
  sku: string;
  name: string;
  unit: string;
  price: string;
  vatApplicable: boolean;
  moq: number;
  itemType: string;
  manufacturingDate: string | null;
  expiryDate: string | null;
  primaryImageId?: string | null;
}

function withPrimaryImage(row: ProductRow) {
  const imageId = row.primaryImageId;
  return {
    ...row,
    primaryImageUrl: imageId ? `/api/v1/files/public/product-images/${String(imageId)}` : null,
  };
}

const PRODUCT_SELECT = `
  SELECT p.id, p.organization_id, p.category_id, p.sku, p.name, p.description,
         p.unit, p.price, p.vat_applicable, p.moq, p.active,
         p.item_type,
         to_char(p.manufacturing_date, 'YYYY-MM-DD') AS manufacturing_date,
         to_char(p.expiry_date, 'YYYY-MM-DD') AS expiry_date,
         p.created_at, p.updated_at,
         pi.id AS primary_image_id
  FROM products p
  LEFT JOIN LATERAL (
    SELECT id FROM product_images
    WHERE product_id = p.id
    ORDER BY is_primary DESC, sort_order ASC
    LIMIT 1
  ) pi ON true
`;

export const catalogModel = {
  /** List products with optional org scope, search, pagination. */
  async listProducts(_userKind: string, orgId: string | null, search: string, limit: number, offset: number) {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (orgId) {
      conditions.push(`p.organization_id = $${params.length + 1}`);
      params.push(orgId);
    }
    if (search) {
      conditions.push(`(p.name ILIKE $${params.length + 1} OR p.sku ILIKE $${params.length + 1})`);
      params.push(`%${search}%`);
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';

    // Total count of all matching rows (not just the rows returned on this page).
    const countResult = await pool.query<{ total: string }>(
      `SELECT COUNT(*) AS total FROM products p${where}`,
      params,
    );
    const total = Number(countResult.rows[0]?.total ?? '0');

    const queryStr = `${PRODUCT_SELECT}${where}
      ORDER BY p.created_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);
    const result = await pool.query(queryStr, params);
    return {
      data: camelizeRows(result.rows as Record<string, unknown>[]).map((row) =>
        withPrimaryImage(row as ProductRow),
      ),
      meta: { total, page: Math.floor(offset / limit) + 1, limit },
    };
  },

  /** Get one product by id. */
  async getProduct(id: string) {
    const result = await pool.query(`${PRODUCT_SELECT} WHERE p.id = $1`, [id]);
    return result.rows.length
      ? withPrimaryImage(camelizeKeys(result.rows[0] as Record<string, unknown>) as ProductRow)
      : null;
  },

  /** Create a product. */
  async createProduct(id: string, orgId: string | null, input: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO products
         (id, organization_id, category_id, sku, name, description, unit, price,
          vat_applicable, moq, active, item_type, manufacturing_date, expiry_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [id, orgId, input.categoryId ?? null, input.sku, input.name, input.description ?? null,
        input.unit, input.price, input.vatApplicable, input.moq, input.active,
        input.itemType ?? 'other', input.manufacturingDate ?? null, input.expiryDate ?? null],
    );
    return { id, ...input };
  },

  /** Update a product (scoped to org). */
  async updateProduct(id: string, orgId: string | null, input: Record<string, unknown>) {
    const entries = Object.entries(input).filter(
      ([key, value]) => key in PRODUCT_COLUMNS && value !== undefined,
    );
    if (entries.length === 0) return this.getProduct(id);
    const sets = entries.map(([key], i) => `${PRODUCT_COLUMNS[key]} = $${i + 2}`);
    const params = [id, ...entries.map(([, value]) => value ?? null), orgId];
    await pool.query(
      `UPDATE products SET ${sets.join(', ')}, updated_at = NOW()
       WHERE id = $1 AND organization_id = $${entries.length + 2}`,
      params,
    );
    return this.getProduct(id);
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
  async listBatches(_userKind: string, orgId: string | null) {
    const result = await pool.query(
      `SELECT b.id, b.product_id, p.name AS product_name, b.batch_number, b.initial_quantity,
              b.current_quantity AS remaining_quantity, b.expiry_date, b.created_at
       FROM batches b
       JOIN products p ON p.id = b.product_id AND p.organization_id = b.organization_id
       WHERE b.organization_id IS NOT DISTINCT FROM $1
       ORDER BY b.created_at DESC`,
      [orgId],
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
  async listPriceTiers(_userKind: string, orgId: string | null) {
    const result = await pool.query(
      `SELECT * FROM price_tiers WHERE organization_id IS NOT DISTINCT FROM $1 ORDER BY min_quantity`,
      [orgId],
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

  /** Get the price for a product at a given quantity, applying the best matching price tier.
   * Falls back to the base product price if no tier matches. */
  async priceForQuantity(orgId: string | null, productId: string, quantity: number) {
    const product = await pool.query<{ id: string; organization_id: string; price: string }>(
      `SELECT id, organization_id, price FROM products WHERE id = $1 AND active = true`,
      [productId],
    );
    if (product.rows.length === 0) {
      throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    }
    const p = product.rows[0];
    if (!p) throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    if (orgId !== null && p.organization_id !== orgId) {
      throw Object.assign(new Error('Product not found in this organization'), {
        statusCode: 404, isOperational: true,
      });
    }

    const tier = await pool.query<{ unit_price: string }>(
      `SELECT unit_price FROM price_tiers
       WHERE product_id = $1 AND organization_id = $2 AND active = true AND min_quantity <= ${quantity}
       ORDER BY min_quantity DESC LIMIT 1`,
      [productId, p.organization_id],
    );

    const unitPrice = tier.rows.length > 0 ? tier.rows[0]!.unit_price : p.price;
    return { productId: p.id, unitPrice, quantity, total: (Number(unitPrice) * quantity).toFixed(2) };
  },

  /** Trace a batch. */
  async traceBatch(batchId: string, orgId: string | null, _userKind: string) {
    const batch = await pool.query(`SELECT * FROM batches WHERE id = $1`, [batchId]);
    if (batch.rows.length === 0) throw Object.assign(new Error('Batch not found'), { statusCode: 404, isOperational: true });
    const b = batch.rows[0];
    if (b.organization_id !== orgId) {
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

  /** List images for a product. URLs are served by the API (see file controller). */
  async listProductImages(productId: string, orgId: string | null) {
    const result = await pool.query(
      `SELECT * FROM product_images WHERE product_id = $1 AND organization_id IS NOT DISTINCT FROM $2
       ORDER BY sort_order ASC, created_at ASC`,
      [productId, orgId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      productId: row.product_id,
      organizationId: row.organization_id,
      imageUrl: `/api/v1/files/public/product-images/${String(row.id)}`,
      objectName: row.object_name,
      altText: row.alt_text,
      sortOrder: row.sort_order,
      isPrimary: row.is_primary,
      createdAt: row.created_at,
    }));
  },

  /** Add an image to a product (max 2 images per product). */
  async createProductImage(id: string, productId: string, orgId: string | null, input: Record<string, unknown>) {
    // Verify product belongs to org
    const product = await pool.query<{ organization_id: string }>(
      `SELECT organization_id FROM products WHERE id = $1`,
      [productId],
    );
    if (product.rows.length === 0) {
      throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    }
    const prod = product.rows[0];
    if (!prod) throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    if (orgId !== null && prod.organization_id !== orgId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }

    // Enforce max 2 images per product
    const count = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM product_images WHERE product_id = $1`,
      [productId],
    );
    if (Number(count.rows[0]?.cnt ?? 0) >= 2) {
      throw Object.assign(new Error('Maximum 2 images allowed per product'), {
        statusCode: 400, isOperational: true, code: 'max_images_reached',
      });
    }

    // If this is the first image or marked primary, handle primary flag
    const isPrimary = input.isPrimary === true;
    const existingCount = Number(count.rows[0]?.cnt ?? 0);
    const sortOrder = existingCount;

    // If setting as primary, unset any existing primary
    if (isPrimary) {
      await pool.query(
        `UPDATE product_images SET is_primary = false WHERE product_id = $1`,
        [productId],
      );
    } else if (existingCount === 0) {
      // First image becomes primary by default
      await pool.query(
        `UPDATE product_images SET is_primary = false WHERE product_id = $1`,
        [productId],
      );
    }

    const objectName = String(input.objectName);
    await pool.query(
      `INSERT INTO product_images (id, product_id, organization_id, object_name, alt_text, sort_order, is_primary)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, productId, orgId, objectName, input.altText ?? null, sortOrder, isPrimary || existingCount === 0],
    );
    // Serve through the API so the browser never needs a MinIO URL (or CORS).
    const imageUrl = `/api/v1/files/public/product-images/${id}`;
    return { id, productId, imageUrl, objectName, altText: input.altText ?? null,
      sortOrder, isPrimary: isPrimary || existingCount === 0 };
  },

  /** Delete a product image (scoped to org). Also removes from MinIO. */
  async deleteProductImage(imageId: string, orgId: string | null) {
    const result = await pool.query(
      `SELECT object_name FROM product_images WHERE id = $1 AND organization_id IS NOT DISTINCT FROM $2`,
      [imageId, orgId],
    );
    if (result.rows.length === 0) {
      throw Object.assign(new Error('Image not found'), { statusCode: 404, isOperational: true });
    }
    const objectName = result.rows[0].object_name;
    await pool.query(
      `DELETE FROM product_images WHERE id = $1 AND organization_id IS NOT DISTINCT FROM $2`,
      [imageId, orgId],
    );
    // Best-effort delete from MinIO
    try {
      await deleteObject(objectName);
    } catch {
      // Ignore MinIO errors on delete
    }
    return { id: imageId };
  },

  /** Set a product image as primary. */
  async setPrimaryProductImage(imageId: string, orgId: string | null) {
    // Unset all primaries for this product first
    await pool.query(
      `UPDATE product_images SET is_primary = false
       WHERE product_id IN (SELECT product_id FROM product_images WHERE id = $1)
       AND organization_id IS NOT DISTINCT FROM $2`,
      [imageId, orgId],
    );
    // Set the selected one as primary
    const result = await pool.query(
      `UPDATE product_images SET is_primary = true WHERE id = $1 AND organization_id IS NOT DISTINCT FROM $2
       RETURNING id`,
      [imageId, orgId],
    );
    if (result.rows.length === 0) {
      throw Object.assign(new Error('Image not found'), { statusCode: 404, isOperational: true });
    }
    return { id: imageId, isPrimary: true };
  },
};
