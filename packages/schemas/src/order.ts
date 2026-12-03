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

export function transitionRule(from: OrderStatus, to: OrderStatus): TransitionRule | undefined {
  return TRANSITIONS[from][to];
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return transitionRule(from, to) !== undefined;
}

export const FINAL_STATUSES: readonly OrderStatus[] = ['Rejected', 'Cancelled', 'Completed'];

export function nextStatuses(from: OrderStatus): OrderStatus[] {
  return Object.keys(TRANSITIONS[from]) as OrderStatus[];
}

/** Cart line item. */
export const cartLineSchema = z.strictObject({
  productId: uuidSchema,
  quantity: quantitySchema,
});
export type CartLine = z.infer<typeof cartLineSchema>;

/** Cart schema. */
export const cartSchema = z.strictObject({
  id: uuidSchema,
  organizationId: uuidSchema,
  lines: z.array(cartLineSchema),
  updatedAt: isoDateTimeSchema,
});
export type Cart = z.infer<typeof cartSchema>;

export const createCartSchema = z.strictObject({
  lines: z.array(cartLineSchema).min(1),
});
export type CreateCartInput = z.infer<typeof createCartSchema>;

export const addCartLineSchema = z.strictObject({
  cartId: uuidSchema,
  productId: uuidSchema,
  quantity: quantitySchema,
});
export type AddCartLineInput = z.infer<typeof addCartLineSchema>;

/** Order status history entry. */
export const orderStatusHistorySchema = z.strictObject({
  id: uuidSchema,
  orderId: uuidSchema,
  fromStatus: z.enum(ORDER_STATUSES),
  toStatus: z.enum(ORDER_STATUSES),
  actor: z.enum(['seller', 'buyer', 'system']),
  actorId: uuidSchema,
  actorName: cleanText(120, 2),
  reason: cleanText(500, 0).optional(),
  createdAt: isoDateTimeSchema,
});
export type OrderStatusHistory = z.infer<typeof orderStatusHistorySchema>;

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
export type OrderLine = z.infer<typeof orderLineSchema>;

export const createOrderLineSchema = z.strictObject({
  productId: uuidSchema,
  quantity: quantitySchema,
});
export type CreateOrderLineInput = z.infer<typeof createOrderLineSchema>;

/** Payment terms. */
export const PAYMENT_TERMS = ['FULL', 'ADVANCE', 'CREDIT'] as const;
export type PaymentTerm = (typeof PAYMENT_TERMS)[number];

export const PAYMENT_STATUSES = ['pending', 'paid', 'partial', 'overdue', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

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
  paymentTerm: z.enum(PAYMENT_TERMS),
  paymentStatus: z.enum(PAYMENT_STATUSES),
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
  paymentTerm: z.enum(PAYMENT_TERMS),
  lines: z.array(createOrderLineSchema).min(1),
  idempotencyKey: idempotencyKeySchema,
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const orderListQuery = listQuery(['orderNumber', 'createdAt', 'total'] as const).extend({
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  search: z.string().max(100).optional(),
});
export type OrderListQuery = z.infer<typeof orderListQuery>;

/** Payment record. */
export const paymentSchema = z.strictObject({
  id: uuidSchema,
  orderId: uuidSchema,
  organizationId: uuidSchema,
  amount: z.string().regex(/^\d+\.\d{2}$/),
  paymentMethod: z.enum(['FULL', 'ADVANCE', 'QR', 'CASH', 'CREDIT']),
  proofSubmitted: z.boolean().default(false),
  proofVerified: z.boolean().default(false),
  createdAt: isoDateTimeSchema,
});
export type Payment = z.infer<typeof paymentSchema>;

export const createPaymentSchema = z.strictObject({
  orderId: uuidSchema.optional(),
  amount: z.string().regex(/^\d+\.\d{2}$/),
  paymentMethod: z.enum(['FULL', 'ADVANCE', 'QR', 'CASH', 'CREDIT']),
});
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;

/** Return request. */
export const RETURN_STATUSES = ['pending', 'approved', 'rejected', 'completed'] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const returnSchema = z.strictObject({
  id: uuidSchema,
  orderId: uuidSchema,
  organizationId: uuidSchema,
  status: z.enum(RETURN_STATUSES),
  reason: cleanText(500, 0),
  pickupRequested: z.boolean().default(false),
  pickupCompleted: z.boolean().default(false),
  stockReturned: z.boolean().default(false),
  creditNoteIssued: z.boolean().default(false),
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
export type CreateReturnInput = z.infer<typeof createReturnSchema>;

export const returnDecisionSchema = z.strictObject({
  returnId: uuidSchema.optional(),
  decision: z.enum(['approve', 'reject']),
  reason: cleanText(500, 0).optional(),
});
export type ReturnDecisionInput = z.infer<typeof returnDecisionSchema>;

/** Credit note. */
export const creditNoteSchema = z.strictObject({
  id: uuidSchema,
  orderId: uuidSchema,
  organizationId: uuidSchema,
  amount: z.string().regex(/^\d+\.\d{2}$/),
  reason: cleanText(500, 0),
  createdAt: isoDateTimeSchema,
});
export type CreditNote = z.infer<typeof creditNoteSchema>;

export const createCreditNoteSchema = z.strictObject({
  orderId: uuidSchema.optional(),
  amount: z.string().regex(/^\d+\.\d{2}$/),
  reason: cleanText(500, 0),
});
export type CreateCreditNoteInput = z.infer<typeof createCreditNoteSchema>;

/** Order state transition event. */
export const orderEventSchema = z.strictObject({
  orderId: uuidSchema,
  fromStatus: z.enum(ORDER_STATUSES),
  toStatus: z.enum(ORDER_STATUSES),
  actor: z.enum(['seller', 'buyer', 'system']),
  actorId: uuidSchema,
  reason: cleanText(500, 0).optional(),
});
export type OrderEvent = z.infer<typeof orderEventSchema>;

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

export const createAuditEventSchema = z.strictObject({
  organizationId: uuidSchema.optional(),
  actorId: uuidSchema.optional(),
  actorName: cleanText(120, 2),
  action: cleanText(100, 2),
  resourceType: cleanText(100, 2),
  resourceId: uuidSchema.nullable().optional(),
  oldValue: cleanText(500, 0).optional(),
  newValue: cleanText(500, 0).optional(),
  ipAddress: cleanText(45, 2).optional(),
});
export type CreateAuditEventInput = z.infer<typeof createAuditEventSchema>;

export const auditEventQuery = listQuery(['createdAt'] as const).extend({
  organizationId: uuidSchema.optional(),
  actorId: uuidSchema.optional(),
  action: cleanText(100, 2).optional(),
  resourceType: cleanText(100, 2).optional(),
  resourceId: uuidSchema.optional(),
  startDate: isoDateTimeSchema.optional(),
  endDate: isoDateTimeSchema.optional(),
});
export type AuditEventQuery = z.infer<typeof auditEventQuery>;

/** Payment proof submission. */
export const paymentProofSchema = z.strictObject({
  id: uuidSchema,
  orderId: uuidSchema,
  organizationId: uuidSchema,
  paymentId: uuidSchema,
  proofImage: z.string().trim().min(1).max(255),
  proofType: z.enum(['QR', 'CASH', 'OTHER']),
  submittedAt: isoDateTimeSchema,
  verified: z.boolean().default(false),
  verifiedBy: uuidSchema.optional(),
  verifiedAt: isoDateTimeSchema.optional(),
});
export type PaymentProof = z.infer<typeof paymentProofSchema>;

export const createPaymentProofSchema = z.strictObject({
  orderId: uuidSchema,
  proofImage: z.string().trim().min(1).max(255),
  proofType: z.enum(['QR', 'CASH', 'OTHER']),
});
export type CreatePaymentProofInput = z.infer<typeof createPaymentProofSchema>;

export const verifyPaymentProofSchema = z.strictObject({
  proofId: uuidSchema,
  verified: z.boolean(),
  reason: cleanText(500, 0).optional(),
});
export type VerifyPaymentProofInput = z.infer<typeof verifyPaymentProofSchema>;

/** Review reply. */
export const reviewReplySchema = z.strictObject({
  id: uuidSchema,
  reviewId: uuidSchema,
  organizationId: uuidSchema,
  reviewerId: uuidSchema,
  reviewerName: cleanText(120, 2),
  comment: cleanText(1000, 0),
  createdAt: isoDateTimeSchema,
});
export type ReviewReply = z.infer<typeof reviewReplySchema>;

export const createReviewReplySchema = z.strictObject({
  reviewId: uuidSchema,
  reviewerId: uuidSchema,
  reviewerName: cleanText(120, 2),
  comment: cleanText(1000, 0),
});
export type CreateReviewReplyInput = z.infer<typeof createReviewReplySchema>;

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

export const createDashboardSchema = z.strictObject({
  organizationId: uuidSchema,
  period: z.enum(['daily', 'weekly', 'monthly']),
  startDate: isoDateTimeSchema,
  endDate: isoDateTimeSchema,
  totalOrders: z.number().int().min(0),
  totalRevenue: z.string().regex(/^\d+\.\d{2}$/),
  totalProfit: z.string().regex(/^\d+\.\d{2}$/),
  totalCustomers: z.number().int().min(0),
  totalProducts: z.number().int().min(0),
});
export type CreateDashboardInput = z.infer<typeof createDashboardSchema>;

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
export type CreateExportInput = z.infer<typeof createExportSchema>;

/** Chat message schema. */
export const chatMessageSchema = z.strictObject({
  id: uuidSchema,
  orderId: uuidSchema.nullable(),
  organizationId: uuidSchema,
  senderId: uuidSchema,
  senderName: cleanText(120, 2),
  senderType: z.enum(['seller', 'buyer', 'customer', 'system']),
  message: cleanText(2000, 1),
  createdAt: isoDateTimeSchema,
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const createChatMessageSchema = z.strictObject({
  orderId: uuidSchema.nullable(),
  senderId: uuidSchema,
  senderName: cleanText(120, 2),
  senderType: z.enum(['seller', 'buyer', 'customer', 'system']),
  message: cleanText(2000, 1),
});
export type CreateChatMessageInput = z.infer<typeof createChatMessageSchema>;

export const chatMessageListQuery = listQuery(['createdAt'] as const).extend({
  orderId: uuidSchema.optional(),
});
export type ChatMessageListQuery = z.infer<typeof chatMessageListQuery>;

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

export const createNotificationSchema = z.strictObject({
  organizationId: uuidSchema,
  userId: uuidSchema.nullable(),
  title: cleanText(120, 2),
  message: cleanText(500, 1),
});
export type CreateNotificationInput = z.infer<typeof createNotificationSchema>;

export const notificationListQuery = listQuery(['createdAt'] as const).extend({
  read: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});
export type NotificationListQuery = z.infer<typeof notificationListQuery>;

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

export const reviewListQuery = listQuery(['createdAt'] as const).extend({
  productId: uuidSchema.optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});
export type ReviewListQuery = z.infer<typeof reviewListQuery>;
