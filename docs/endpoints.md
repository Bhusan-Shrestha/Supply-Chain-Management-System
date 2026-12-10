# SCMS API Endpoint Reference

Complete endpoint reference for the Express 5 modular monolith. API base URL: `http://localhost:4000`; API routes use `/api/v1`. Health and metrics are also mounted at the root for container checks.

---

## Authentication

### Login and sessions

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/auth/login` | public | Authenticate user; returns an access token |
| POST | `/api/v1/auth/refresh` | public | Refresh access token using refresh token |
| POST | `/api/v1/auth/logout` | public | Logout and revoke refresh token |
| POST | `/api/v1/auth/verify-email` | public | Verify email with token |
| POST | `/api/v1/auth/forgot-password` | public | Request password reset email |
| POST | `/api/v1/auth/reset-password` | public | Confirm password reset with token |

### Registration

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/auth/register/organization` | public | Register new organization (pending approval) |

### Email Verification

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/auth/request-verify-email` | public | Request email verification token |
| POST | `/api/v1/auth/verify-email` | public | Verify email with token |

### Password Reset

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/auth/forgot-password` | public | Request password reset token |
| POST | `/api/v1/auth/reset-password` | public | Reset password with token |

### Whoami

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/auth/me` | authenticated | Return current user session |

### Email Delivery

All transactional emails (verification links, password reset links) are sent via **Mailpit** SMTP at `localhost:1025`. The Mailpit web UI is available at `http://localhost:8025` for inspecting sent emails during development.

---

## Identity and organizations

### Users

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/users` | `user.create` | Create a user in the current organization |
| GET | `/api/v1/users` | `user.view` | List users in organization |
| GET | `/api/v1/users/:id` | `user.view` | Get user details |
| PUT | `/api/v1/users/:id` | `user.update` | Update user |
| POST | `/api/v1/users/:id/deactivate` | `user.deactivate` | Deactivate user |
| POST | `/api/v1/users/:id/activate` | `user.update` | Activate user |
| POST | `/api/v1/users/:id/permissions` | `permission.assign` | Set user permissions |

### Organizations

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/organizations` | `org.view` | List organizations (tenant-scoped) |
| GET | `/api/v1/organizations/:id` | `org.view` | Get organization details |
| POST | `/api/v1/organizations/register` | public | Register new organization (pending approval) |
| POST | `/api/v1/organizations/:id/decision` | `org.view` | Approve/reject own organization |
| POST | `/api/v1/organizations/:id/suspend` | `org.view` | Suspend own organization |
| POST | `/api/v1/organizations/:id/reactivate` | `org.view` | Reactivate own organization |

### Trade Rules

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/trade-rules` | authenticated | List trade rules |
| POST | `/api/v1/trade-rules` | authenticated | Create trade rule |
| PATCH | `/api/v1/trade-rules/:id` | authenticated | Enable or disable a trade rule (`{ "allowed": boolean }`) |
| GET | `/api/v1/trade-rules/check` | authenticated | Check if trade is allowed between org types |

### Reference Data (Nepal)

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/reference/provinces` | public | List provinces |
| GET | `/api/v1/reference/districts?province=Bagmati` | public | List districts for a province name |
| GET | `/api/v1/reference/local-levels?districtId=...` | public | List local levels |
| GET | `/api/v1/reference/marketplace` | public (auth optional) | List active marketplace products with supplier names |

District and local-level IDs are UUIDs from the reference tables. Address registration and address forms submit those UUIDs.

### Approval Rules

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/approval-rules` | `approval.manage_rules` | Create approval rule |

### Approval Requests

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/approval-requests` | authenticated | Create approval request |
| POST | `/api/v1/approval-requests/:id/decision` | `approval.decide` | Approve/reject request |

### Me

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/me` | authenticated | Return current user profile (name, email, phone) |
| PUT | `/api/v1/me` | authenticated | Update current user profile (name, email, phone) |
| POST | `/api/v1/me/password` | authenticated | Change current user's password (requires current password) |

### Addresses

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/addresses` | `address.manage` | List addresses |
| POST | `/api/v1/addresses` | `address.manage` | Create address |
| GET | `/api/v1/addresses/:id` | `address.manage` | Get address details |
| PUT | `/api/v1/addresses/:id` | `address.manage` | Update address |
| DELETE | `/api/v1/addresses/:id` | `address.manage` | Delete address |

Address create/update requests use `{ name, type, panVat, mobile, address }`; `address` contains the province, district UUID, local-level UUID, ward, and street fields.

---

## Catalog

### Products

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/products` | `product.view` | List products (tenant-scoped, search, pagination) |
| POST | `/api/v1/products` | `product.create` | Create product |
| GET | `/api/v1/products/:id` | `product.view` | Get product details |
| PUT | `/api/v1/products/:id` | `product.update` | Update product |
| DELETE | `/api/v1/products/:id` | `product.delete` | Delete product |

### Product Images

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/products/:productId/images` | `product.view` | List images for a product |
| POST | `/api/v1/products/:productId/images` | `product.update` | Upload product image (max 2 per product) |
| DELETE | `/api/v1/products/images/:imageId` | `product.update` | Delete product image |
| POST | `/api/v1/products/images/:imageId/primary` | `product.update` | Set product image as primary |

### Categories

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/categories` | `product.view` | List categories |
| POST | `/api/v1/categories` | `product.create` | Create category |

### Price Tiers

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/price-tiers` | `product.view` | List the caller organization's price tiers |
| POST | `/api/v1/price-tiers` | `product.create` | Create price tier |

### Discounts

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/discounts` | `discount.manage` | List discounts (tenant-scoped) |
| GET | `/api/v1/discounts/:id` | `discount.manage` | Get discount details |
| POST | `/api/v1/discounts` | `discount.manage` | Create discount |
| PUT | `/api/v1/discounts/:id` | `discount.manage` | Update discount |
| DELETE | `/api/v1/discounts/:id` | `discount.manage` | Delete discount |

### Batches

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/batches` | `product.view` | List the caller organization's batches |
| POST | `/api/v1/batches` | `batch.manage` | Create batch |
| GET | `/api/v1/batches/:id/trace` | `product.view` | Trace a batch through product lineage (organization-scoped) |

### Utilities

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/price-quote` | authenticated | Server-calculated price quote (MOQ, tier pricing, VAT) |

The Quotes screen uses `POST /api/v1/price-quote` as a calculator. It does not create or persist quote requests; there is no `/api/v1/quotes` resource.

---

## Inventory

### Stock Movements

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/stock/movements` | `inventory.view` | List movements for the authenticated organization |
| POST | `/api/v1/stock/movements` | `stock.adjust` | Record an organization-owned IN or OUT movement; OUT cannot exceed unreserved stock |

### Stock Balances

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/stock/balances` | `inventory.view` | List balances for the authenticated organization |

### Stock Transfers

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/stock/transfers` | `stock.transfer` | List the current organization's recorded transfers |
| POST | `/api/v1/stock/transfers` | `stock.transfer` | Transfer stock between organization-owned warehouses with sufficient available balance |

Transfer records are stored from migration `003_stock_transfers.sql`; transfers created before that migration cannot be reconstructed from their unpaired movement rows.

### Stock Allocation

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/stock/allocate/fefo` | `stock.adjust` | Allocate the caller organization's stock (FEFO) |

### Near-Expiry Alerts

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/stock/near-expiry` | `inventory.view` | List the caller organization's near-expiry batches |

### Reservations

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/stock/reservations` | `inventory.view` | List the caller organization's reservations |
| POST | `/api/v1/stock/reservations` | `stock.adjust` | Reserve available stock in an organization-owned warehouse |
| POST | `/api/v1/stock/reservations/:id/release` | `stock.adjust` | Release a caller-visible reservation and restore its stock balance |

### Warehouses / Locations

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/warehouses` | `warehouse.view` | List the caller organization's warehouses |
| POST | `/api/v1/warehouses` | `warehouse.manage` | Create warehouse |
| GET | `/api/v1/warehouses/:id` | `warehouse.view` | Get a warehouse only if it belongs to the caller's organization |
| GET | `/api/v1/inventory` | authenticated | Get organization-scoped inventory summary |

The Locations & Depots screen uses the `/warehouses` endpoints; there is no separate `/locations` API.

### BOMs

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/boms` | `bom.manage` | List BOMs (tenant-scoped) |
| GET | `/api/v1/boms/:id` | `bom.manage` | Get BOM details |
| POST | `/api/v1/boms` | `bom.manage` | Create BOM |
| PUT | `/api/v1/boms/:id` | `bom.manage` | Update BOM |
| DELETE | `/api/v1/boms/:id` | `bom.manage` | Delete BOM |

### Production Runs

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/production` | `production.view` | List production runs (tenant-scoped) |
| GET | `/api/v1/production/:id` | `production.view` | Get production run details |
| POST | `/api/v1/production` | `production.run` | Run production (consume inputs, create output batch, record wastage) |

### Approval Rules

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/approval-rules` | `approval.manage_rules` | List approval rules |
| POST | `/api/v1/approval-rules` | `approval.manage_rules` | Create approval rule |

### Approval Requests

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/approval-requests` | `approval.decide` | List approval requests (tenant-scoped) |
| GET | `/api/v1/approval-requests/:id` | `approval.decide` | Get approval request details |
| POST | `/api/v1/approval-requests` | `approval.decide` | Create approval request |
| POST | `/api/v1/approval-requests/:id/decision` | `approval.decide` | Approve/reject approval request |

### Returns (extended)

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/returns/:id/request-pickup` | `return.receive` | Request pickup for approved return |
| POST | `/api/v1/returns/:id/complete-pickup` | `return.receive` | Mark pickup as completed |
| POST | `/api/v1/returns/:id/return-stock` | `return.receive` | Mark stock as returned |
| POST | `/api/v1/returns/:id/issue-credit-note` | `credit.manage` | Issue credit note for approved return |

---

## Orders

### Cart

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/cart` | `order.create` | Get cart |
| POST | `/api/v1/cart` | `order.create` | Create cart |
| POST | `/api/v1/cart/lines` | `order.create` | Add cart line |
| DELETE | `/api/v1/cart/lines/:productId` | `order.create` | Remove cart line |
| DELETE | `/api/v1/cart` | `order.create` | Clear cart |

### Orders

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/orders` | `order.view` | List orders for the caller's organization or orders they created |
| GET | `/api/v1/orders/seller` | `order.view` | List orders by seller |
| GET | `/api/v1/orders/buyer` | `order.view` | List orders by buyer |
| GET | `/api/v1/orders/:id` | `order.view` | Get order details only when the caller is a party or creator |
| POST | `/api/v1/orders` | `order.create` | Create order (idempotent); server validates organization types and derives line prices and VAT from the seller's active catalog |

Order creation accepts `sellerOrganizationId`, optional matching `buyerOrganizationId`, `paymentTerm`, `idempotencyKey`, and `lines` containing only `productId` and `quantity`. The buyer organization is taken from the authenticated user; client-supplied organization types, product details, prices, and totals are not accepted.

Order state changes lock the order row, verify that the caller belongs to the required order party, and enforce the documented state transition.

### Order State Transitions

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/orders/:id/approve` | `order.approve` | Approve order (Pending → Approved) |
| POST | `/api/v1/orders/:id/reject` | `order.reject` | Reject order |
| POST | `/api/v1/orders/:id/cancel` | `order.cancel` | Cancel order |
| POST | `/api/v1/orders/:id/process` | `order.process` | Process order (Approved → Processing) |
| POST | `/api/v1/orders/:id/ship` | `order.process` | Ship order (Processing → Shipped) |
| POST | `/api/v1/orders/:id/receive` | `order.receive` | Receive order (Shipped → Received) |
| POST | `/api/v1/orders/:id/complete` | `order.process` | Complete order (Received → Completed) |
| POST | `/api/v1/orders/:id/reopen` | `order.cancel` | Reopen order (Cancelled → Pending) |

### Order Tracking

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/orders/:id/tracking` | `order.view` | Get order tracking details |
| GET | `/api/v1/tracking/search` | `order.view` | Search order/batch by number or scanned code |

### Claims

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/orders/:id/claims` | `order.view` | File a claim on an order |
| GET | `/api/v1/orders/:id/claims` | `order.view` | List claims for an order |
| GET | `/api/v1/claims` | `return.view` | List claims |
| GET | `/api/v1/claims/:id` | `return.view` | Get claim details |
| POST | `/api/v1/claims` | `return.request` | Create a claim |
| POST | `/api/v1/claims/:id/decide` | `return.decide` | Approve/reject claim |

### Returns

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/orders/:id/returns` | `return.request` | Request return |
| GET | `/api/v1/returns` | `return.view` | List returns |
| GET | `/api/v1/returns/:id` | `return.view` | Get return details |
| POST | `/api/v1/returns` | `return.request` | Create a return |
| POST | `/api/v1/returns/:id/decide` | `return.decide` | Approve/reject return |

### Credit Notes

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/orders/:id/credit-notes` | `credit.manage` | Create credit note |
| GET | `/api/v1/orders/:id/credit-notes` | `credit.manage` | List credit notes for order |
| GET | `/api/v1/credit-notes` | `credit.manage` | List credit notes |
| GET | `/api/v1/credit-notes/:id` | `credit.manage` | Get credit note details |
| POST | `/api/v1/credit-notes` | `credit.manage` | Create a credit note |

---

## Shipments

### Shipments

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/shipments` | `shipment.view` | List shipments for the caller's order parties or orders they created |
| POST | `/api/v1/shipments` | `shipment.create` | Create a shipment only for a visible Processing order |
| GET | `/api/v1/shipments/:id` | `shipment.view` | Get shipment details only for an order visible to the caller |

### Shipment Lifecycle

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/shipments/:id/assign` | `shipment.assign` | Assign a visible pending shipment |
| POST | `/api/v1/shipments/:id/dispatch` | `shipment.dispatch` | Dispatch a visible assigned shipment |
| POST | `/api/v1/shipments/:id/deliver` | `shipment.deliver` | Deliver a visible dispatched shipment |
| POST | `/api/v1/shipments/:id/return` | `shipment.deliver` | Return a visible delivered shipment to sender |

---

## Communication

### Notifications

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/notifications` | `dashboard.view` | List notifications (cursor pagination with `?cursor=`) |
| POST | `/api/v1/notifications` | `dashboard.view` | Create notification |
| POST | `/api/v1/notifications/:id/read` | `dashboard.view` | Mark notification as read |

### Reviews

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/reviews` | `product.view` | List reviews |
| POST | `/api/v1/reviews` | `product.view` | Create review |
| POST | `/api/v1/reviews/:id/reply` | `review.reply` | Reply to review |

### File Uploads

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/files/upload/prepare` | authenticated | Prepare file upload (get presigned URL) |
| POST | `/api/v1/files/upload/:id/confirm` | authenticated | Confirm file upload completion |
| GET | `/api/v1/files/:id/url` | authenticated | Get presigned download URL for file |
| DELETE | `/api/v1/files/:id` | authenticated | Delete file |

### Email Job Queue (Maintenance)

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/maintenance/email/process` | `platform.audit.view` | Process pending email jobs |
| GET | `/api/v1/maintenance/email/failed` | `platform.audit.view` | List failed email jobs |
| POST | `/api/v1/maintenance/email/failed/:id/retry` | `platform.audit.view` | Retry a failed email job |

### Data Retention Cleanup (Maintenance)

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/maintenance/cleanup/notifications` | `platform.audit.view` | Delete notifications older than 90 days |
| POST | `/api/v1/maintenance/cleanup/audit-events` | `platform.audit.view` | Delete audit events older than 1 year |
| POST | `/api/v1/maintenance/outbox/process` | `platform.audit.view` | Process pending outbox events |

---

## Dashboards, exports, and audit

### Dashboards

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/dashboards` | `dashboard.view` | List dashboard snapshots |
| POST | `/api/v1/dashboards` | `dashboard.view` | Create dashboard snapshot |
| GET | `/api/v1/dashboards/organization` | `dashboard.view` | Organization dashboard: aggregated metrics (orders by status, stock) |

### Export Jobs

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/exports` | `report.export` | List export jobs (cursor pagination) |
| POST | `/api/v1/exports` | `report.export` | Create export job (PDF or Excel) |
| GET | `/api/v1/exports/:id` | `report.export` | Get export job details and download URL |
| POST | `/api/v1/exports/:id/process` | `report.export` | Process export job: generate file and get 24-hour download URL |

### Audit Events

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/audit-events` | `audit.view` | List audit events (search, filter, cursor pagination) |
| GET | `/api/v1/audit-events/:id` | `audit.view` | Get audit event details |
| POST | `/api/v1/audit-events` | `audit.view` | Create audit event |
| GET | `/api/v1/audit-events/stats` | `audit.view` | Audit statistics (by action, resource type, date) |

---

## Application-wide endpoints

### Health and metrics

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/health` | public | Health check |
| GET | `/health/live` | public | Liveness check |
| GET | `/health/ready` | public | Readiness check |
| GET | `/metrics` | public | Prometheus metrics |
| GET | `/api/v1/health` | public | API-prefixed health check |
| GET | `/api/v1/health/live` | public | API-prefixed liveness check |
| GET | `/api/v1/health/ready` | public | API-prefixed readiness check |
| GET | `/api/v1/metrics` | public | API-prefixed metrics endpoint |

### Public routes (no token required)

| Method | Path |
|--------|------|
| POST | `/api/v1/auth/login` |
| POST | `/api/v1/auth/refresh` |
| POST | `/api/v1/auth/logout` |
| POST | `/api/v1/auth/forgot-password` |
| POST | `/api/v1/auth/reset-password` |
| POST | `/api/v1/auth/verify-email` |
| POST | `/api/v1/auth/request-verify-email` |
| POST | `/api/v1/auth/register/organization` |
| GET | `/api/v1/reference/provinces` |
| GET | `/api/v1/reference/districts` |
| GET | `/api/v1/reference/local-levels` |
| GET | `/api/v1/reference/marketplace` |
| GET | `/health` |
| GET | `/health/live` |
| GET | `/health/ready` |
| GET | `/metrics` |
| GET | `/api/v1/health` |
| GET | `/api/v1/health/live` |
| GET | `/api/v1/health/ready` |
| GET | `/api/v1/metrics` |
