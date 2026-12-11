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

/** Suggested item types. The field is free text, so an organization can add its own. */
export const PRODUCT_ITEM_TYPES = ['material', 'food', 'other'] as const;
export type ProductItemType = (typeof PRODUCT_ITEM_TYPES)[number];

/** Any item type: one of the presets above or a custom value typed by the organization. */
export const productItemTypeSchema = z.string().trim().min(1, 'Enter an item type').max(40);

/** Calendar date in `YYYY-MM-DD` form, as produced by <input type="date">. */
export const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date');

function refineProductDates(
  value: {
    itemType?: string;
    manufacturingDate?: string | null;
    expiryDate?: string | null;
  },
  ctx: z.RefinementCtx,
) {
  if (value.itemType?.toLowerCase() === 'food' && !value.expiryDate) {
    ctx.addIssue({
      code: 'custom',
      path: ['expiryDate'],
      message: 'Expiry date is required for food items',
    });
  }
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
  itemType: productItemTypeSchema.default('material'),
  manufacturingDate: dateOnlySchema.nullable().optional(),
  expiryDate: dateOnlySchema.nullable().optional(),
  primaryImageUrl: z.string().nullable().optional(),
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
  itemType: productItemTypeSchema.default('material'),
  manufacturingDate: dateOnlySchema.nullable().optional(),
  expiryDate: dateOnlySchema.nullable().optional(),
} as const;

export const createProductSchema = z.strictObject(productWriteFields).superRefine(refineProductDates);
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = z.strictObject(productWriteFields).partial();
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const productListQuery = listQuery(['name', 'sku', 'price', 'created_at'] as const).extend({
  search: z.string().max(100).optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  categoryId: uuidSchema.optional(),
});
export type ProductListQuery = z.infer<typeof productListQuery>;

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

export const NEPAL_VAT_RATE = '0.13';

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
export type CreatePriceTierInput = z.infer<typeof createPriceTierSchema>;

/** Unit conversion: how many of `toUnit` equal one `fromUnit`. */
export const unitConversionSchema = z.strictObject({
  id: uuidSchema,
  fromUnit: z.string().trim().min(1).max(30),
  toUnit: z.string().trim().min(1).max(30),
  factor: z.number().positive('Conversion factor must be positive'),
  active: z.boolean().default(true),
  createdAt: isoDateTimeSchema,
});
export type UnitConversion = z.infer<typeof unitConversionSchema>;

export const createUnitConversionSchema = z.strictObject({
  fromUnit: z.string().trim().min(1).max(30),
  toUnit: z.string().trim().min(1).max(30),
  factor: z.number().positive('Conversion factor must be positive'),
});
export type CreateUnitConversionInput = z.infer<typeof createUnitConversionSchema>;

export const priceQuoteRequestSchema = z.strictObject({
  productId: uuidSchema,
  quantity: z.number().int().positive('Quantity must be greater than zero'),
});
export type PriceQuoteRequest = z.infer<typeof priceQuoteRequestSchema>;

export const priceQuoteSchema = z.strictObject({
  productId: uuidSchema,
  sku: skuSchema,
  name: cleanText(120, 2),
  unit: z.string().trim().min(1).max(30),
  quantity: z.number().int().positive(),
  unitPrice: z.string().regex(/^\d+\.\d{2}$/),
  lineSubtotal: z.string().regex(/^\d+\.\d{2}$/),
  vatApplicable: z.boolean(),
  vatRate: z.string().regex(/^\d+\.\d{2}$/),
  vatAmount: z.string().regex(/^\d+\.\d{2}$/),
  lineTotal: z.string().regex(/^\d+\.\d{2}$/),
  moq: z.number().int().min(1),
  tierApplied: z.number().int().min(0).nullable().optional(),
});
export type PriceQuote = z.infer<typeof priceQuoteSchema>;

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

export const createProductImageSchema = z.strictObject({
  productId: uuidSchema,
  imageUrl: z.string().url(),
  altText: cleanText(200, 0).optional(),
  isPrimary: z.boolean().default(false),
});
export type CreateProductImageInput = z.infer<typeof createProductImageSchema>;
