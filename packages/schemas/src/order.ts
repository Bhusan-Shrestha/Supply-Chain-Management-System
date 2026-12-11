import { z } from 'zod';
import { uuidSchema, skuSchema, quantitySchema, isoDateTimeSchema, idempotencyKeySchema } from './primitives';
import { cleanText } from './text';
import { listQuery } from './pagination';
import type { Permission } from './permissions';

export const ORDER_STATUSES = [
  'Pending',
  'Approved',
  'Rejected',
  'Cancelled',
  'Processing',
  'Shipped',
  'Received',
  'Completed',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type OrderActor = 'seller' | 'buyer' | 'system';

export interface TransitionRule {
  actor: OrderActor;
  /** Permission the acting user needs. The customer has it implicitly. */
  permission?: Permission;
}

/** The order lifecycle (requirements section 6). Anything not listed is illegal. */
const TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, TransitionRule>>> = {
  Pending: {
    Approved: { actor: 'seller', permission: 'order.approve' },
    Rejected: { actor: 'seller', permission: 'order.reject' },
    Cancelled: { actor: 'buyer', permission: 'order.cancel' },
  },
  Approved: {
    Processing: { actor: 'seller', permission: 'order.process' },
    Rejected: { actor: 'seller', permission: 'order.reject' },
    Cancelled: { actor: 'buyer', permission: 'order.cancel' },
  },
  Processing: {
    Shipped: { actor: 'seller', permission: 'shipment.dispatch' },
    Rejected: { actor: 'seller', permission: 'order.reject' },
    Cancelled: { actor: 'buyer', permission: 'order.cancel' },
  },
  Shipped: { Received: { actor: 'buyer', permission: 'order.receive' } },
  Received: { Completed: { actor: 'system' } },
  Rejected: {},
  Cancelled: {},
  Completed: {},
};

/** Cart line item. */
export const cartLineSchema = z.strictObject({
  productId: uuidSchema,
  quantity: quantitySchema,
});

/** Cart schema. */
export const cartSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  lines: z.array(cartLineSchema),
  updatedAt: isoDateTimeSchema,
});
export type Cart = z.infer<typeof cartSchema>;

/** Order line item with price/VAT snapshot. */
export const orderLineSchema = z.strictObject({
  id: uuidSchema,
  orderId: uuidSchema,
  productId: uuidSchema,
  sku: skuSchema,
  name: cleanText(120, 2),
  unit: z.string().trim().min(1).max(30),
  quantity: quantitySchema,
  unitPrice: z.string().regex(/^\d+\.\d{2}$/),
  lineSubtotal: z.string().regex(/^\d+\.\d{2}$/),
  vatApplicable: z.boolean(),
  vatAmount: z.string().regex(/^\d+\.\d{2}$/),
  lineTotal: z.string().regex(/^\d+\.\d{2}$/),
});

export const createOrderLineSchema = z.strictObject({
  productId: uuidSchema,
  quantity: quantitySchema,
});

/** Order schema. */
export const orderSchema = z.strictObject({
  id: uuidSchema,
  orderNumber: z.string().trim().min(1).max(50),
  organizationId: uuidSchema,
  sellerOrganizationId: uuidSchema,
  sellerOrganizationType: z.enum(['manufacturer', 'wholesaler', 'retailer']),
  buyerOrganizationId: uuidSchema.nullable(),
  buyerOrganizationType: z.enum(['manufacturer', 'wholesaler', 'retailer', 'customer']).optional(),
  status: z.enum(ORDER_STATUSES),
  lines: z.array(orderLineSchema),
  subtotal: z.string().regex(/^\d+\.\d{2}$/),
  vatAmount: z.string().regex(/^\d+\.\d{2}$/),
  total: z.string().regex(/^\d+\.\d{2}$/),
  idempotencyKey: idempotencyKeySchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Order = z.infer<typeof orderSchema>;

export const createOrderSchema = z.strictObject({
  sellerOrganizationId: uuidSchema,
  buyerOrganizationId: z.union([uuidSchema, z.literal(''), z.null()]).optional(),
  lines: z.array(createOrderLineSchema).min(1),
  idempotencyKey: idempotencyKeySchema,
});

/** Return request. */
export const RETURN_STATUSES = ['pending', 'approved', 'rejected', 'completed'] as const;

export const returnSchema = z.strictObject({
  id: uuidSchema,
  orderId: uuidSchema,
  organizationId: uuidSchema,
  status: z.enum(RETURN_STATUSES),
  reason: cleanText(500, 0),
  pickupRequested: z.boolean().default(false),
  pickupCompleted: z.boolean().default(false),
  stockReturned: z.boolean().default(false),
  createdAt: isoDateTimeSchema,
  decidedAt: isoDateTimeSchema.optional(),
  decidedBy: uuidSchema.optional(),
});
export type Return = z.infer<typeof returnSchema>;

export const createReturnSchema = z.strictObject({
  orderId: uuidSchema.optional(),
  reason: cleanText(500, 0),
  pickupRequested: z.boolean().default(false),
});

/** Audit event schema. */
export const auditEventSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  actorId: uuidSchema,
  actorName: cleanText(120, 2),
  action: cleanText(100, 2),
  resourceType: cleanText(100, 2),
  resourceId: uuidSchema.nullable(),
  oldValue: cleanText(500, 0).optional(),
  newValue: cleanText(500, 0).optional(),
  ipAddress: cleanText(45, 2).optional(),
  createdAt: isoDateTimeSchema,
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

/** Dashboard read model - aggregated data for organization dashboards */
export const dashboardSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  period: z.enum(['daily', 'weekly', 'monthly']),
  startDate: isoDateTimeSchema,
  endDate: isoDateTimeSchema,
  totalOrders: z.number().int().min(0),
  totalRevenue: z.string().regex(/^\d+\.\d{2}$/),
  totalProfit: z.string().regex(/^\d+\.\d{2}$/),
  totalCustomers: z.number().int().min(0),
  totalProducts: z.number().int().min(0),
  createdAt: isoDateTimeSchema,
});
export type Dashboard = z.infer<typeof dashboardSchema>;

/** Export job schema. */
export const exportSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  type: z.enum(['pdf', 'excel']),
  reportType: z.enum(['orders', 'inventory', 'customers', 'payments']),
  status: z.enum(['pending', 'processing', 'completed', 'failed']),
  downloadUrl: z.string().optional(),
  expiresAt: isoDateTimeSchema.optional(),
  createdAt: isoDateTimeSchema,
});
export type Export = z.infer<typeof exportSchema>;

export const createExportSchema = z.strictObject({
  organizationId: uuidSchema,
  type: z.enum(['pdf', 'excel']),
  reportType: z.enum(['orders', 'inventory', 'customers', 'payments']),
});

/** Notification schema. */
export const notificationSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  userId: uuidSchema.nullable(),
  title: cleanText(120, 2),
  message: cleanText(500, 1),
  read: z.boolean().default(false),
  createdAt: isoDateTimeSchema,
});
export type Notification = z.infer<typeof notificationSchema>;

/** Review schema. */
export const reviewSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  productId: uuidSchema,
  orderId: uuidSchema.nullable(),
  reviewerId: uuidSchema,
  reviewerName: cleanText(120, 2),
  rating: z.number().int().min(1).max(5),
  comment: cleanText(1000, 0).optional(),
  createdAt: isoDateTimeSchema,
});
export type Review = z.infer<typeof reviewSchema>;

export const createReviewSchema = z.strictObject({
  productId: uuidSchema,
  orderId: uuidSchema.nullable(),
  rating: z.number().int().min(1).max(5),
  comment: cleanText(1000, 0).optional(),
});
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
