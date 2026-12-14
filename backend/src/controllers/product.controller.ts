// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { catalogModel } from '../models/catalog.model.js';
import { z } from 'zod';
import { parsePagination } from '../utils/pagination.js';

const crypto = { randomUUID };

/** Item types live in the `item_types` table (shared presets plus each organization's own). */
const itemTypeSchema = z.string().trim().min(1).max(40);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

const productFields = {
  categoryId: z.string().uuid().optional(),
  sku: z.string().min(1).max(50),
  name: z.string().min(1).max(120),
  description: z.string().optional(),
  unit: z.string().min(1).max(30),
  price: z.string().regex(/^\d+(\.\d{1,2})?$/),
  vatApplicable: z.boolean().default(true),
  moq: z.number().int().min(1).default(1),
  active: z.boolean().default(true),
  itemType: itemTypeSchema.default('Material'),
  manufacturingDate: dateSchema,
  expiryDate: dateSchema.nullable().optional(),
};

const createProductInput = z.strictObject(productFields);
const updateProductInput = z.strictObject({
  categoryId: z.string().uuid().optional(),
  sku: z.string().min(1).max(50).optional(),
  name: z.string().min(1).max(120).optional(),
  description: z.string().optional(),
  unit: z.string().min(1).max(30).optional(),
  price: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  vatApplicable: z.boolean().optional(),
  moq: z.number().int().min(1).optional(),
  active: z.boolean().optional(),
  listed: z.boolean().optional(),
  itemType: itemTypeSchema.optional(),
  manufacturingDate: dateSchema.optional(),
  expiryDate: dateSchema.nullable().optional(),
});

/**
 * Manufacture date is always required. Expiry date is required only when the item type says so
 * (food, medicine ...). Dates are checked against the type stored in the database.
 */
async function assertProductDates(
  orgId: string | null,
  input: { itemType: string; manufacturingDate?: string | null; expiryDate?: string | null },
) {
  const fail = (path: string, message: string, code: string) =>
    Object.assign(new Error(message), {
      statusCode: 400, isOperational: true, code, issues: [{ path, message }],
    });
  const type = await catalogModel.findItemType(orgId, input.itemType);
  if (!type) throw fail('itemType', `Unknown item type "${input.itemType}". Add it first.`, 'unknown_item_type');
  if (!input.manufacturingDate) throw fail('manufacturingDate', 'Manufacture date is required', 'manufacturing_date_required');
  if (type.requiresExpiry && !input.expiryDate) {
    throw fail('expiryDate', `Expiry date is required for ${type.name} items`, 'expiry_date_required');
  }
  if (input.expiryDate && input.expiryDate < input.manufacturingDate) {
    throw fail('expiryDate', 'Expiry date cannot be before the manufacture date', 'invalid_expiry_date');
  }
  return type;
}

export const productController = {
  async listItemTypes(req: Request, res: Response) {
    const items = await catalogModel.listItemTypes(req.user?.organizationId ?? null);
    res.json({ items });
  },

  async createItemType(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    if (!orgId) throw Object.assign(new Error('Organization scope is required'), { statusCode: 403, isOperational: true });
    const { name, requiresExpiry } = z.object({
      name: z.string().trim().min(2, 'Enter at least 2 characters').max(40),
      requiresExpiry: z.boolean().default(false),
    }).parse(req.body);
    try {
      res.status(201).json(await catalogModel.createItemType(crypto.randomUUID(), orgId, name, requiresExpiry));
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw Object.assign(new Error(`The item type "${name}" already exists`), {
          statusCode: 409, isOperational: true, code: 'item_type_exists',
          issues: [{ path: 'name', message: 'This item type already exists' }],
        });
      }
      throw err;
    }
  },

  async removeItemType(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const result = await catalogModel.deleteItemType(req.params.id as string, orgId);
    if (result === 'not_found') throw Object.assign(new Error('Item type not found, or it is a shared preset'), { statusCode: 404, isOperational: true });
    if (result === 'in_use') throw Object.assign(new Error('Products still use this item type'), { statusCode: 409, isOperational: true, code: 'item_type_in_use' });
    res.status(204).end();
  },

  async list(req: Request, res: Response) {
    const { limit, offset } = parsePagination(req.query);
    const search = req.query.search ?? '';
    const userKind = req.user?.kind ?? 'retailer';
    const orgId = req.user?.organizationId ?? null;
    const result = await catalogModel.listProducts(userKind, orgId, String(search), limit, offset);
    res.json(result);
  },

  async getById(req: Request, res: Response) {
    const product = await catalogModel.getProduct(req.params.id as string);
    if (!product || product.organizationId !== req.user?.organizationId) throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    res.json(product);
  },

  async create(req: Request, res: Response) {
    const input = createProductInput.parse(req.body);
    const orgId = req.user?.organizationId ?? null;
    const type = await assertProductDates(orgId, input);
    const id = crypto.randomUUID();
    let created;
    try {
      created = await catalogModel.createProduct(id, orgId, { ...input, itemType: type.name });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw Object.assign(new Error(`SKU "${input.sku}" already exists in your catalog`), {
          statusCode: 409, isOperational: true, code: 'sku_taken',
          issues: [{ path: 'sku', message: 'This SKU is already used' }],
        });
      }
      throw err;
    }
    res.status(201).json(created);
  },

  async update(req: Request, res: Response) {
    const input = updateProductInput.parse(req.body);
    const orgId = req.user?.organizationId ?? null;
    const existing = await catalogModel.getProduct(req.params.id as string);
    if (!existing) {
      throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    }
    if (existing.organizationId !== orgId) {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }
    // Validate against the merged result so clearing the expiry date of a food
    // item or changing the item type to food is caught even on partial updates.
    const type = await assertProductDates(orgId, {
      itemType: input.itemType ?? existing.itemType,
      manufacturingDate:
        input.manufacturingDate !== undefined
          ? input.manufacturingDate
          : existing.manufacturingDate,
      expiryDate:
        input.expiryDate !== undefined ? input.expiryDate : existing.expiryDate,
    });
    let updated;
    try {
      updated = await catalogModel.updateProduct(req.params.id as string, orgId, {
        ...input,
        ...(input.itemType ? { itemType: type.name } : {}),
      });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw Object.assign(new Error('This SKU is already used'), {
          statusCode: 409, isOperational: true, code: 'sku_taken',
          issues: [{ path: 'sku', message: 'This SKU is already used' }],
        });
      }
      throw err;
    }
    res.json(updated);
  },

  async remove(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    try {
      const removed = await catalogModel.deleteProduct(req.params.id as string, orgId);
      if (!removed) throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    } catch (err) {
      if ((err as { code?: string }).code === '23503') {
        throw Object.assign(new Error('This product is used by orders or stock history. Mark it inactive instead.'), {
          statusCode: 409, isOperational: true, code: 'product_in_use',
        });
      }
      throw err;
    }
    res.status(204).end();
  },

  async listCategories(req: Request, res: Response) {
    const categories = await catalogModel.listCategories(req.user?.organizationId ?? null);
    res.json(categories);
  },

  async createCategory(req: Request, res: Response) {
    const { name, description, active } = z.object({
      name: z.string().min(1).max(80),
      description: z.string().optional(),
      active: z.boolean().default(true),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const created = await catalogModel.createCategory(id, req.user?.organizationId ?? null, name, description ?? null, active);
    res.status(201).json(created);
  },

  async updateCategory(req: Request, res: Response) {
    const input = z.object({
      name: z.string().trim().min(1).max(80).optional(),
      description: z.string().max(500).nullable().optional(),
      active: z.boolean().optional(),
    }).parse(req.body);
    const updated = await catalogModel.updateCategory(req.params.id as string, req.user?.organizationId ?? null, input);
    if (!updated) throw Object.assign(new Error('Category not found, or it belongs to another organization'), { statusCode: 404, isOperational: true });
    res.json(updated);
  },

  async removeCategory(req: Request, res: Response) {
    const removed = await catalogModel.deleteCategory(req.params.id as string, req.user?.organizationId ?? null);
    if (!removed) throw Object.assign(new Error('Category not found, or it belongs to another organization'), { statusCode: 404, isOperational: true });
    res.status(204).end();
  },

  async updatePriceTier(req: Request, res: Response) {
    const input = z.object({
      minQuantity: z.number().int().min(1).optional(),
      unitPrice: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
      active: z.boolean().optional(),
    }).parse(req.body);
    const updated = await catalogModel.updatePriceTier(req.params.id as string, req.user?.organizationId ?? null, input);
    if (!updated) throw Object.assign(new Error('Price tier not found'), { statusCode: 404, isOperational: true });
    res.json(updated);
  },

  async removePriceTier(req: Request, res: Response) {
    const removed = await catalogModel.deletePriceTier(req.params.id as string, req.user?.organizationId ?? null);
    if (!removed) throw Object.assign(new Error('Price tier not found'), { statusCode: 404, isOperational: true });
    res.status(204).end();
  },

  async updateBatch(req: Request, res: Response) {
    const input = z.object({
      batchNumber: z.string().trim().min(1).max(50),
      expiryDate: z.union([z.literal('').transform(() => null), z.string().date()]).nullable(),
      initialQuantity: z.number().int().positive(),
    }).parse(req.body);
    const result = await catalogModel.updateBatch(req.params.id as string, req.user?.organizationId ?? null, input);
    if (result === 'not_found') throw Object.assign(new Error('Batch not found'), { statusCode: 404, isOperational: true });
    if (result === 'in_use') throw Object.assign(new Error('Part of this batch was already moved or sold, so its quantity cannot change'), { statusCode: 409, isOperational: true, code: 'batch_in_use' });
    if (result === 'bad_expiry') throw Object.assign(new Error('Expiry date cannot be before the manufacturing date'), { statusCode: 400, isOperational: true });
    res.json({ id: req.params.id, ...input });
  },

  async removeBatch(req: Request, res: Response) {
    const result = await catalogModel.deleteBatch(req.params.id as string, req.user?.organizationId ?? null);
    if (result === 'not_found') throw Object.assign(new Error('Batch not found'), { statusCode: 404, isOperational: true });
    if (result === 'in_use') throw Object.assign(new Error('Part of this batch was already moved or sold, so it cannot be deleted'), { statusCode: 409, isOperational: true, code: 'batch_in_use' });
    res.status(204).end();
  },

  async listBatches(req: Request, res: Response) {
    const user = req.user;
    const batches = await catalogModel.listBatches(user.kind, user.organizationId);
    res.json(batches);
  },

  async createBatch(req: Request, res: Response) {
    const { productId, batchNumber, manufacturingDate, expiryDate, initialQuantity } = z.object({
      productId: z.string().uuid(),
      batchNumber: z.string().min(1).max(50),
      // A date input left empty arrives as ''.
      manufacturingDate: z.union([z.literal('').transform(() => undefined), z.string().date()]).optional(),
      expiryDate: z.union([z.literal('').transform(() => undefined), z.string().date()]).optional(),
      initialQuantity: z.number().int().min(0),
    }).refine((b) => !b.manufacturingDate || !b.expiryDate || b.expiryDate >= b.manufacturingDate, {
      message: 'Expiry date cannot be before the manufacturing date', path: ['expiryDate'],
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await catalogModel.createBatch(id, orgId, {
      productId, batchNumber, manufacturingDate, expiryDate, initialQuantity,
    });
    res.status(201).json(created);
  },

  async listPriceTiers(req: Request, res: Response) {
    const user = req.user;
    const tiers = await catalogModel.listPriceTiers(user.kind, user.organizationId);
    res.json(tiers);
  },

  async createPriceTier(req: Request, res: Response) {
    const { productId, minQuantity, unitPrice } = z.object({
      productId: z.string().uuid(),
      minQuantity: z.number().int().min(1),
      unitPrice: z.string().regex(/^\d+\.\d{2}$/),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await catalogModel.createPriceTier(id, orgId, { productId, minQuantity, unitPrice });
    res.status(201).json(created);
  },



  /** List product images. */
  async listProductImages(req: Request, res: Response) {
    const { productId } = z.object({ productId: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;
    const images = await catalogModel.listProductImages(productId, orgId);
    res.json(images);
  },

  /** Upload/add a product image (max 2). Accepts objectName from object storage upload. */
  async createProductImage(req: Request, res: Response) {
    const { productId } = z.object({ productId: z.string().uuid() }).parse(req.params);
    const { objectName, altText, isPrimary } = z.object({
      objectName: z.string().min(1),
      altText: z.string().min(1).max(200).optional(),
      isPrimary: z.boolean().optional(),
    }).parse(req.body);
    const orgId = req.user?.organizationId ?? null;
    // Product images are served publicly, so only this organization's own image upload qualifies.
    if (!objectName.startsWith(`product_image/${String(orgId)}/`) || objectName.includes('..')) {
      throw Object.assign(new Error('Upload the image first'), { statusCode: 400, isOperational: true, code: 'invalid_object' });
    }
    const id = crypto.randomUUID();
    const created = await catalogModel.createProductImage(id, productId, orgId, {
      objectName, altText: altText ?? null, isPrimary: isPrimary ?? false,
    });
    res.status(201).json(created);
  },

  /** Delete a product image. */
  async deleteProductImage(req: Request, res: Response) {
    const { imageId } = z.object({ imageId: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;
    const deleted = await catalogModel.deleteProductImage(imageId, orgId);
    res.json(deleted);
  },

  /** Set a product image as primary. */
  async setPrimaryProductImage(req: Request, res: Response) {
    const { imageId } = z.object({ imageId: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;
    const result = await catalogModel.setPrimaryProductImage(imageId, orgId);
    res.json(result);
  },
};
