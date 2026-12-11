import { z } from 'zod';
import { isoDateTimeSchema, uuidSchema } from './primitives';
import { cleanText } from './text';

export const STOCK_MOVEMENT_TYPES = ['IN', 'OUT', 'ADJUSTMENT', 'TRANSFER'] as const;

export const stockMovementSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  productId: uuidSchema,
  // Read-only details joined by the API so a screen never has to print a UUID.
  productName: z.string().nullable().optional(),
  sku: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
  batchId: uuidSchema.nullable().optional(),
  type: z.enum(STOCK_MOVEMENT_TYPES),
  quantity: z.number().int(),
  reference: cleanText(100, 0).optional(),
  reason: cleanText(200, 2),
  createdAt: isoDateTimeSchema,
});
export type StockMovement = z.infer<typeof stockMovementSchema>;

export const stockBalanceSchema = z.strictObject({
  productId: uuidSchema,
  // Read-only details joined by the API so a screen never has to print a UUID.
  productName: z.string().nullable().optional(),
  sku: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
  onHand: z.number().int().min(0),
  reserved: z.number().int().min(0),
  available: z.number().int().min(0),
  updatedAt: isoDateTimeSchema,
});
export type StockBalance = z.infer<typeof stockBalanceSchema>;

export const recordStockMovementSchema = z.strictObject({
  productId: uuidSchema,
  batchId: uuidSchema.nullable().optional(),
  batchNumber: z.string().trim().min(1).max(50).optional(),
  expiryDate: isoDateTimeSchema.optional(),
  type: z.enum(['IN', 'OUT']),
  quantity: z.number().int().positive('Quantity must be greater than zero'),
  reference: cleanText(100, 0).optional(),
  reason: cleanText(200, 2),
});

export const reservationSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  productId: uuidSchema,
  productName: z.string().optional(),
  quantity: z.number().int().positive(),
  unitPrice: z.string().optional(),
  status: z.enum(['active', 'released', 'consumed']),
  createdAt: isoDateTimeSchema,
});
export type Reservation = z.infer<typeof reservationSchema>;

export const createReservationSchema = z.strictObject({
  productId: uuidSchema,
  quantity: z.number().int().positive('Quantity must be greater than zero'),
  /** Snapshot of the unit price. When omitted the product's catalog price is used. */
  unitPrice: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Enter a valid decimal price')
    .optional(),
});

export const bomLineSchema = z.strictObject({
  componentProductId: uuidSchema,
  quantity: z.number().int().positive(),
});

export const bomSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  finishedProductId: uuidSchema,
  version: z.string().trim().min(1).max(30),
  lines: z.array(bomLineSchema).min(1),
  active: z.boolean(),
  createdAt: isoDateTimeSchema,
});
export type Bom = z.infer<typeof bomSchema>;

export const createBomSchema = z.strictObject({
  finishedProductId: uuidSchema,
  version: z.string().trim().min(1).max(30),
  lines: z.array(bomLineSchema).min(1).max(40),
});

export const productionRunSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  bomId: uuidSchema,
  outputQuantity: z.number().int().positive(),
  outputBatchId: uuidSchema,
  wastage: z.number().int().min(0),
  createdAt: isoDateTimeSchema,
});
export type ProductionRun = z.infer<typeof productionRunSchema>;