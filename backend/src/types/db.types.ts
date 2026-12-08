// Shared type interfaces for database model return types
// These types match the PostgreSQL schema and are used by model methods

export type DbUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  passwordHash: string;
  kind: string;
  organizationId: string | null;
  organizationName: string | null;
  organizationType: string | null;
  active: boolean;
  approved: boolean;
  verified: boolean;
  locked: boolean;
  lockedUntil: Date | null;
  failedAttempts: number;
  verificationTokenHash: string | null;
  resetTokenHash: string | null;
  resetTokenExpiresAt: Date | null;
  permissions: string[];
  twoFactorEnabled: boolean;
  twoFactorSecret: string | null;
  twoFactorRecoveryCodes: string[];
  createdAt: Date;
  updatedAt: Date;
};

export type DbOrganization = {
  id: string;
  name: string;
  type: string;
  panVat: string;
  mobile: string | null;
  address: Record<string, unknown> | null;
  status: string;
  approved: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type DbProduct = {
  id: string;
  organizationId: string;
  sku: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  unit: string;
  price: number;
  cost: number;
  vatRate: number;
  moq: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type DbBatch = {
  id: string;
  productId: string;
  organizationId: string;
  batchNumber: string;
  quantity: number;
  unit: string;
  expiryDate: Date | null;
  manufacturedAt: Date | null;
  receivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DbWarehouse = {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  location: string | null;
  capacity: number | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DbStockMovement = {
  id: string;
  organizationId: string;
  productId: string;
  batchId: string | null;
  warehouseId: string | null;
  type: string;
  quantity: number;
  unit: string;
  referenceId: string | null;
  referenceType: string | null;
  createdAt: Date;
};

export type DbStockBalance = {
  id: string;
  organizationId: string;
  productId: string;
  batchId: string | null;
  warehouseId: string | null;
  quantity: number;
  unit: string;
  updatedAt: Date;
};

export type DbStockReservation = {
  id: string;
  organizationId: string;
  productId: string;
  batchId: string | null;
  warehouseId: string | null;
  orderId: string | null;
  quantity: number;
  unit: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};

export type DbOrder = {
  id: string;
  organizationId: string;
  sellerOrganizationId: string;
  buyerOrganizationId: string | null;
  status: string;
  paymentTerm: string | null;
  idempotencyKey: string | null;
  subtotal: number;
  tax: number;
  total: number;
  currency: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

export type DbOrderLine = {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
  tax: number;
};

export type DbShipment = {
  id: string;
  orderId: string;
  status: string;
  trackingNumber: string | null;
  carrier: string | null;
  assignedTo: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DbPayment = {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  method: string;
  status: string;
  reference: string | null;
  createdAt: Date;
};

export type DbReturn = {
  id: string;
  orderId: string;
  status: string;
  reason: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DbClaim = {
  id: string;
  orderId: string;
  status: string;
  reason: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DbCreditNote = {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: Date;
};

export type DbInvoice = {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: Date;
};

export type DbReview = {
  id: string;
  productId: string;
  userId: string;
  rating: number;
  comment: string | null;
  createdAt: Date;
};

export type DbFile = {
  id: string;
  organizationId: string;
  filename: string;
  contentType: string;
  status: string;
  objectName: string;
  purpose: string;
  createdAt: Date;
  updatedAt: Date;
};

export type DbNotification = {
  id: string;
  organizationId: string;
  userId: string | null;
  title: string;
  message: string;
  read: boolean;
  createdAt: Date;
};

export type DbChatMessage = {
  id: string;
  orderId: string | null;
  organizationId: string | null;
  senderId: string | null;
  senderName: string;
  senderType: string;
  message: string;
  createdAt: Date;
};

export type DbAuditEvent = {
  id: string;
  organizationId: string | null;
  actorId: string | null;
  actorName: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  oldValue: string | null;
  newValue: string | null;
  ipAddress: string | null;
  createdAt: Date;
};

export type DbApprovalRule = {
  id: string;
  organizationId: string;
  name: string;
  conditions: Record<string, unknown>;
  action: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type DbApprovalRequest = {
  id: string;
  organizationId: string;
  ruleId: string | null;
  requesterId: string;
  status: string;
  reason: string | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DbTradeRule = {
  id: string;
  sellerOrgType: string;
  buyerOrgType: string;
  allowed: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type DbBOM = {
  id: string;
  finishedProductId: string;
  organizationId: string;
  version: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type DbBOMLine = {
  id: string;
  bomId: string;
  componentProductId: string;
  quantity: number;
  unit: string;
};

export type DbProductionRun = {
  id: string;
  organizationId: string;
  bomId: string;
  status: string;
  outputBatchId: string | null;
  wastage: number;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
};

export type DbDiscount = {
  id: string;
  organizationId: string;
  name: string;
  code: string | null;
  type: string;
  value: number;
  minOrderAmount: number | null;
  maxDiscount: number | null;
  startsAt: Date | null;
  expiresAt: Date | null;
  active: boolean;
  createdAt: Date;
};

export type DbPriceTier = {
  id: string;
  organizationId: string;
  productId: string;
  minQuantity: number;
  price: number;
  createdAt: Date;
};

export type DbUnitConversion = {
  id: string;
  productId: string;
  fromUnit: string;
  toUnit: string;
  factor: number;
  createdAt: Date;
};

export type DbAddress = {
  id: string;
  organizationId: string;
  name: string;
  type: string;
  panVat: string | null;
  mobile: string | null;
  address: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
};

export type DbExportJob = {
  id: string;
  organizationId: string;
  reportType: string;
  status: string;
  filePath: string | null;
  downloadUrl: string | null;
  expiresAt: Date | null;
  rowCount: number;
  truncated: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type DbEmailJob = {
  id: string;
  type: string;
  recipient: string;
  subject: string;
  status: string;
  attempts: number;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DbOutboxEntry = {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: string;
  published: boolean;
  publishedAt: Date | null;
  createdAt: Date;
};

export type DbStockTransfer = {
  id: string;
  organizationId: string;
  productId: string;
  batchId: string | null;
  sourceWarehouseId: string;
  destWarehouseId: string;
  quantity: number;
  unit: string;
  status: string;
  outboundMovementId: string | null;
  inboundMovementId: string | null;
  createdAt: Date;
};

export type DbNearExpiryAlert = {
  id: string;
  organizationId: string;
  batchId: string;
  productId: string;
  expiryDate: Date;
  quantity: number;
  unit: string;
  alertSent: boolean;
  createdAt: Date;
};

export type DbTwoFactorChallenge = {
  userId: string;
  rememberMe: boolean;
};

export type DbSession = {
  id: string;
  userId: string;
  refreshTokenHash: string;
  expiresAt: Date;
  rememberMe: boolean;
  revoked: boolean;
  createdAt: Date;
};
