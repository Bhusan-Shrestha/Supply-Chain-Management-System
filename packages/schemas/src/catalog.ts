import { z } from 'zod';
import { listQuery } from './pagination';
import { isoDateTimeSchema, skuSchema, uuidSchema } from './primitives';
import { cleanText } from './text';

export const categorySchema = z.strictObject({
  id: uuidSchema,
  name: cleanText(80, 2),
  description: cleanText(300, 0).optional(),
  active: z.boolean().default(true),
  createdAt: isoDateTimeSchema,
});
export type Category = z.infer<typeof categorySchema>;

export const createCategorySchema = z.strictObject({
  name: cleanText(80, 2),
  description: cleanText(300, 0).optional(),
  active: z.boolean().default(true),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

/** Item types come from the database (`/item-types`): shared presets plus each organization's own. */
export const productItemTypeSchema = z.string().trim().min(1, 'Choose an item type').max(40);

/** Calendar date in `YYYY-MM-DD` form, as produced by <input type="date">. */
export const dateOnlySchema = z
  .string()
  .trim()
  .min(1, 'Choose a date')
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date');

/**
 * Whether an expiry date is required depends on the item type, which lives in the database,
 * so the form and the API check that rule against the chosen type. Only the date order is here.
 */
function refineProductDates(
  value: { manufacturingDate?: string | null; expiryDate?: string | null },
  ctx: z.RefinementCtx,
) {
  if (value.manufacturingDate && value.expiryDate && value.expiryDate < value.manufacturingDate) {
    ctx.addIssue({
      code: 'custom',
      path: ['expiryDate'],
      message: 'Expiry date cannot be before the manufacture date',
    });
  }
}

export const productSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  categoryId: uuidSchema.nullable().optional(),
  sku: skuSchema,
  name: cleanText(120, 2),
  description: cleanText(500, 0).optional(),
  unit: z.string().trim().min(1).max(30),
  price: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Enter a valid decimal price'),
  vatApplicable: z.boolean().default(true),
  moq: z.number().int().min(1).default(1),
  active: z.boolean().default(true),
  itemType: productItemTypeSchema.default('Material'),
  manufacturingDate: dateOnlySchema,
  expiryDate: dateOnlySchema.nullable().optional(),
  primaryImageUrl: z.string().nullable().optional(),
  listed: z.boolean().optional(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema.optional(),
});
export type Product = z.infer<typeof productSchema>;

const productWriteFields = {
  categoryId: uuidSchema.nullable().optional(),
  sku: skuSchema,
  name: cleanText(120, 2),
  description: cleanText(500, 0).optional(),
  unit: z.string().trim().min(1).max(30),
  price: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Enter a valid decimal price'),
  vatApplicable: z.boolean().default(true),
  moq: z.number().int().min(1).default(1),
  active: z.boolean().default(true),
  itemType: productItemTypeSchema.default('Material'),
  manufacturingDate: dateOnlySchema,
  expiryDate: dateOnlySchema.nullable().optional(),
} as const;

export const createProductSchema = z.strictObject(productWriteFields).superRefine(refineProductDates);

export const batchSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  productId: uuidSchema,
  batchNumber: z.string().trim().min(1).max(50),
  manufacturingDate: isoDateTimeSchema.optional(),
  expiryDate: isoDateTimeSchema.optional(),
  initialQuantity: z.number().int().min(0),
  currentQuantity: z.number().int().min(0),
  createdAt: isoDateTimeSchema,
});
export type Batch = z.infer<typeof batchSchema>;

export const createBatchSchema = z.strictObject({
  productId: uuidSchema,
  batchNumber: z.string().trim().min(1).max(50),
  manufacturingDate: isoDateTimeSchema.optional(),
  expiryDate: isoDateTimeSchema.optional(),
  initialQuantity: z.number().int().min(0),
});
export type CreateBatchInput = z.infer<typeof createBatchSchema>;

/** Quantity tier pricing: price per unit when buying at least `minQuantity`. */
export const priceTierSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  productId: uuidSchema,
  minQuantity: z.number().int().min(1),
  unitPrice: z.string().regex(/^\d+\.\d{2}$/, 'Enter a valid decimal price'),
  active: z.boolean().default(true),
  createdAt: isoDateTimeSchema,
});
export type PriceTier = z.infer<typeof priceTierSchema>;

export const createPriceTierSchema = z.strictObject({
  productId: uuidSchema,
  minQuantity: z.number().int().min(1),
  unitPrice: z.string().regex(/^\d+\.\d{2}$/, 'Enter a valid decimal price'),
  active: z.boolean().default(true),
});

export const productImageSchema = z.strictObject({
  id: uuidSchema,
  productId: uuidSchema,
  organizationId: uuidSchema,
  imageUrl: z.string().url(),
  altText: cleanText(200, 0).nullable(),
  sortOrder: z.number().int().min(0),
  isPrimary: z.boolean(),
  createdAt: isoDateTimeSchema,
});
export type ProductImage = z.infer<typeof productImageSchema>;
