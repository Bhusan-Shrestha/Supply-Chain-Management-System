// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { deleteObject } from '../utils/objectStorage.js';
import { rupees } from '../utils/money.js';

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
  listed: 'listed',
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
         p.unit, p.price, p.vat_applicable, p.moq, p.active, p.listed,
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

const duplicateTier = () => Object.assign(new Error('This product already has a price for that quantity. Edit it instead.'), {
  statusCode: 409, isOperational: true, code: 'duplicate_price_tier',
});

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
        input.unit, rupees(input.price), input.vatApplicable, input.moq, input.active,
        input.itemType ?? 'Material', input.manufacturingDate, input.expiryDate ?? null],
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
    const params = [id, ...entries.map(([key, value]) => (key === 'price' ? rupees(value) : (value ?? null))), orgId];
    await pool.query(
      `UPDATE products SET ${sets.join(', ')}, updated_at = NOW()
       WHERE id = $1 AND organization_id = $${entries.length + 2}`,
      params,
    );
    return this.getProduct(id);
  },

  /** Delete a product (scoped to org). Returns false when nothing matched. */
  async deleteProduct(id: string, orgId: string | null) {
    const result = await pool.query(`DELETE FROM products WHERE id = $1 AND organization_id = $2`, [id, orgId]);
    return (result.rowCount ?? 0) > 0;
  },

  /** Shared presets plus this organization's own item types. */
  async listItemTypes(orgId: string | null) {
    const result = await pool.query(
      `SELECT id, name, requires_expiry, organization_id IS NULL AS preset
       FROM item_types
       WHERE organization_id IS NULL OR organization_id IS NOT DISTINCT FROM $1
       ORDER BY preset DESC, name`,
      [orgId],
    );
    return camelizeRows(result.rows);
  },

  /** Look an item type up by name (case-insensitive) among presets and the org's own types. */
  async findItemType(orgId: string | null, name: string) {
    const result = await pool.query<{ name: string; requires_expiry: boolean }>(
      `SELECT name, requires_expiry FROM item_types
       WHERE lower(name) = lower($2) AND (organization_id IS NULL OR organization_id IS NOT DISTINCT FROM $1)
       ORDER BY organization_id NULLS LAST LIMIT 1`,
      [orgId, name],
    );
    const row = result.rows[0];
    return row ? { name: row.name, requiresExpiry: row.requires_expiry } : null;
  },

  async createItemType(id: string, orgId: string, name: string, requiresExpiry: boolean) {
    await pool.query(
      `INSERT INTO item_types (id, organization_id, name, requires_expiry) VALUES ($1, $2, $3, $4)`,
      [id, orgId, name, requiresExpiry],
    );
    return { id, name, requiresExpiry, preset: false };
  },

  /** Only an organization's own, unused types can be removed. */
  async deleteItemType(id: string, orgId: string | null): Promise<'deleted' | 'not_found' | 'in_use'> {
    const found = await pool.query<{ name: string }>(
      `SELECT name FROM item_types WHERE id = $1 AND organization_id = $2`,
      [id, orgId],
    );
    const type = found.rows[0];
    if (!type) return 'not_found';
    const used = await pool.query(
      `SELECT 1 FROM products WHERE organization_id = $1 AND lower(item_type) = lower($2) LIMIT 1`,
      [orgId, type.name],
    );
    if ((used.rowCount ?? 0) > 0) return 'in_use';
    await pool.query(`DELETE FROM item_types WHERE id = $1`, [id]);
    return 'deleted';
  },

  /** List categories. */
  async listCategories(orgId: string | null) {
    const result = await pool.query(
      `SELECT c.id, c.name, c.description, c.active, c.created_at, o.name AS organization_name,
              (c.organization_id IS NULL OR c.organization_id IS NOT DISTINCT FROM $1) AS mine
       FROM categories c LEFT JOIN organizations o ON o.id = c.organization_id ORDER BY c.name`,
      [orgId],
    );
    const rows = camelizeRows(result.rows);
    return { data: rows, items: rows, meta: { total: rows.length, page: 1, limit: rows.length } };
  },

  /** Create a category. */
  async createCategory(id: string, orgId: string | null, name: string, description: string | null, active: boolean) {
    await pool.query(`INSERT INTO categories (id, organization_id, name, description, active) VALUES ($1, $2, $3, $4, $5)`,
      [id, orgId, name, description, active]);
    return { id, name, description, active };
  },

  /** A category can be changed by the organization that made it; one with no owner, by any that manages products. */
  async updateCategory(id: string, orgId: string | null, input: { name?: string; description?: string | null; active?: boolean }) {
    const result = await pool.query(
      `UPDATE categories SET name = COALESCE($3, name),
              description = CASE WHEN $4::boolean THEN $5 ELSE description END,
              active = COALESCE($6, active)
       WHERE id = $1 AND (organization_id = $2 OR organization_id IS NULL) RETURNING id, name, description, active`,
      [id, orgId, input.name ?? null, input.description !== undefined, input.description ?? null, input.active ?? null],
    );
    return result.rows[0] ? camelizeKeys(result.rows[0]) : null;
  },

  async deleteCategory(id: string, orgId: string | null) {
    const result = await pool.query(`DELETE FROM categories WHERE id = $1 AND (organization_id = $2 OR organization_id IS NULL)`, [id, orgId]);
    if (!result.rowCount) return false;
    // Buyers' copies of a product keep the seller's category id, so clear it for everyone.
    await pool.query(`UPDATE products SET category_id = NULL WHERE category_id = $1`, [id]);
    return true;
  },

  async updatePriceTier(id: string, orgId: string | null, input: { minQuantity?: number; unitPrice?: string; active?: boolean }) {
    if (input.minQuantity !== undefined) {
      const clash = await pool.query(
        `SELECT 1 FROM price_tiers WHERE id <> $1 AND min_quantity = $2
           AND product_id = (SELECT product_id FROM price_tiers WHERE id = $1 AND organization_id = $3)`,
        [id, input.minQuantity, orgId],
      );
      if (clash.rows.length) throw duplicateTier();
    }
    const result = await pool.query(
      `UPDATE price_tiers SET min_quantity = COALESCE($3, min_quantity), unit_price = COALESCE($4, unit_price),
              active = COALESCE($5, active)
       WHERE id = $1 AND organization_id = $2 RETURNING *`,
      [id, orgId, input.minQuantity ?? null, input.unitPrice ? rupees(input.unitPrice) : null, input.active ?? null],
    );
    return result.rows[0] ? camelizeKeys(result.rows[0]) : null;
  },

  async deletePriceTier(id: string, orgId: string | null) {
    const result = await pool.query(`DELETE FROM price_tiers WHERE id = $1 AND organization_id = $2`, [id, orgId]);
    return (result.rowCount ?? 0) > 0;
  },

  /** Number and expiry can always be corrected; the quantity only while none of it has been moved or sold. */
  async updateBatch(id: string, orgId: string | null, input: { batchNumber: string; expiryDate: string | null; initialQuantity: number }):
    Promise<'updated' | 'not_found' | 'in_use' | 'bad_expiry'> {
    const client = await pool.connect();
    const stop = async <T>(result: T) => { await client.query('ROLLBACK'); return result; };
    try {
      await client.query('BEGIN');
      const found = await client.query<{ product_id: string; initial_quantity: number; current_quantity: number; bad_expiry: boolean | null }>(
        `SELECT product_id, initial_quantity, current_quantity, $3::date < manufacturing_date AS bad_expiry
         FROM batches WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
        [id, orgId, input.expiryDate],
      );
      const batch = found.rows[0];
      if (!batch) return await stop('not_found' as const);
      if (batch.bad_expiry) return await stop('bad_expiry' as const);
      const change = input.initialQuantity - batch.initial_quantity;
      if (change !== 0) {
        const moved = await client.query(`SELECT 1 FROM stock_movements WHERE batch_id = $1 AND reference NOT LIKE 'BATCH %' LIMIT 1`, [id]);
        if (batch.initial_quantity !== batch.current_quantity || (moved.rowCount ?? 0) > 0) return await stop('in_use' as const);
        await client.query(
          `INSERT INTO stock_balances (product_id, on_hand, reserved, available, updated_at)
           VALUES ($1, 0, 0, 0, NOW()) ON CONFLICT (product_id) DO NOTHING`,
          [batch.product_id],
        );
        const stock = await client.query(
          `UPDATE stock_balances SET on_hand = on_hand + $2, available = available + $2, updated_at = NOW()
           WHERE product_id = $1 AND available + $2 >= 0`,
          [batch.product_id, change],
        );
        if (!stock.rowCount) return await stop('in_use' as const);
      }
      await client.query(
        `UPDATE batches SET batch_number = $2, expiry_date = $3, initial_quantity = $4, current_quantity = current_quantity + $5 WHERE id = $1`,
        [id, input.batchNumber, input.expiryDate, input.initialQuantity, change],
      );
      const movement = await client.query(
        `UPDATE stock_movements SET quantity = $2, reference = $3 WHERE batch_id = $1 AND reference LIKE 'BATCH %'`,
        [id, input.initialQuantity, `BATCH ${input.batchNumber}`],
      );
      // A batch first recorded with nothing in it has no receipt yet.
      if (!movement.rowCount) {
        await client.query(
          `INSERT INTO stock_movements (id, organization_id, product_id, batch_id, type, quantity, reference, reason)
           VALUES (gen_random_uuid(), $1, $2, $3, 'IN', $4, $5, 'Batch received')`,
          [orgId, batch.product_id, id, input.initialQuantity, `BATCH ${input.batchNumber}`],
        );
      }
      await client.query('COMMIT');
      return 'updated';
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  /** A batch can be removed only while none of it has been moved or sold. */
  async deleteBatch(id: string, orgId: string | null): Promise<'deleted' | 'not_found' | 'in_use'> {
    const batch = await pool.query<{ initial_quantity: number; current_quantity: number }>(
      `SELECT initial_quantity, current_quantity FROM batches WHERE id = $1 AND organization_id = $2`, [id, orgId]);
    const row = batch.rows[0];
    if (!row) return 'not_found';
    const moved = await pool.query(`SELECT 1 FROM stock_movements WHERE batch_id = $1 AND reference NOT LIKE 'BATCH %' LIMIT 1`, [id]);
    if (row.initial_quantity !== row.current_quantity || (moved.rowCount ?? 0) > 0) return 'in_use';
    // Take the received stock back out, then remove the batch and its creation movement.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const taken = await client.query(
        `UPDATE stock_balances sb SET on_hand = on_hand - $2, available = available - $2, updated_at = NOW()
         FROM batches b WHERE b.id = $1 AND sb.product_id = b.product_id AND sb.available >= $2`,
        [id, row.initial_quantity],
      );
      if (row.initial_quantity > 0 && taken.rowCount === 0) {
        await client.query('ROLLBACK');
        return 'in_use';
      }
      await client.query(`DELETE FROM stock_movements WHERE batch_id = $1`, [id]);
      await client.query(`DELETE FROM batches WHERE id = $1`, [id]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return 'deleted';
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

  /**
   * Create a batch and receive its quantity into stock in one transaction: the batch, an IN
   * movement and the product balance always agree.
   */
  async createBatch(id: string, orgId: string | null, input: Record<string, unknown>) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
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
      const quantity = Number(input.initialQuantity);
      if (quantity > 0) {
        await client.query(
          `INSERT INTO stock_movements (id, organization_id, product_id, batch_id, type, quantity, reference, reason)
           VALUES (gen_random_uuid(), $1, $2, $3, 'IN', $4, $5, $6)`,
          [orgId, input.productId, id, quantity, `BATCH ${String(input.batchNumber)}`, 'Batch received'],
        );
        await client.query(
          `INSERT INTO stock_balances (product_id, on_hand, reserved, available, updated_at)
           VALUES ($1, $2, 0, $2, NOW())
           ON CONFLICT (product_id)
           DO UPDATE SET on_hand = stock_balances.on_hand + $2,
                         available = stock_balances.available + $2,
                         updated_at = NOW()`,
          [input.productId, quantity],
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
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
    const clash = await pool.query(
      `SELECT 1 FROM price_tiers WHERE organization_id IS NOT DISTINCT FROM $1 AND product_id = $2 AND min_quantity = $3`,
      [orgId, input.productId, input.minQuantity],
    );
    if (clash.rows.length) throw duplicateTier();
    const result = await pool.query(
      `INSERT INTO price_tiers (id, organization_id, product_id, min_quantity, unit_price, active)
       SELECT $1, $2, p.id, $4, $5, true
       FROM products p
       WHERE p.id = $3 AND p.organization_id IS NOT DISTINCT FROM $2
       RETURNING id`,
      [id, orgId, input.productId, input.minQuantity, rupees(input.unitPrice)],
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
    // Serve through the API so the browser never needs a storage URL (or CORS).
    const imageUrl = `/api/v1/files/public/product-images/${id}`;
    return { id, productId, imageUrl, objectName, altText: input.altText ?? null,
      sortOrder, isPrimary: isPrimary || existingCount === 0 };
  },

  /** Delete a product image (scoped to org). Also removes from object storage. */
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
    // A buyer's copy of a product shares the file, so keep it while any row still points at it.
    const shared = await pool.query('SELECT 1 FROM product_images WHERE object_name = $1 LIMIT 1', [objectName]);
    if (shared.rowCount) return { id: imageId };
    // Best-effort delete from object storage
    try {
      await deleteObject(objectName);
    } catch {
      // Ignore storage errors on delete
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
