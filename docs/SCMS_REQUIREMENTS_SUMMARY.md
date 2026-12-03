# SCMS Requirements Specification — Modular Monolith

> Based on the supplied SCMS Requirements Specification, Draft 0.1, 9 October 2026.
> Architecture direction: one modular-monolith backend, not microservices.

## 1. Purpose and actors

SCMS supports controlled trade between manufacturers, wholesalers, retailers and individual customers. It records purchases, sales, stock movements and shipments, with strict organization-level data isolation.

Actors:
- **Platform super admin:** approves, rejects, suspends and reactivates organizations; locks users; views platform-wide counts. Organization business-data views are read-only and audited.
- **Organization super admin:** manages users, groups, permissions, warehouses, catalog and orders within the organization.
- **Organization member:** access is limited by group permissions and direct grants.
- **Delivery user:** sees and updates assigned shipments only.
- **Customer:** self-registers, searches retailer products, manages addresses/cart, orders, reviews and returns.
- Organization types: manufacturer, wholesaler and retailer.

## 2. Trade rules

Enforce server-side using `trade_rules`:
- Manufacturer → manufacturer or wholesaler.
- Wholesaler → wholesaler or retailer.
- Retailer → customer.
- Both organizations must be approved and active.
- No self-trading.
- Retailers cannot buy directly from manufacturers.
- Wholesalers cannot sell to customers.

## 3. Functional requirements

| Domain | Capabilities |
|---|---|
| AUTH | Organization/customer registration; email/password login; short-lived access + rotating refresh tokens; family revocation; lockout; Argon2id; reset and verification links |
| ORG | Registration profile/documents; approval, rejection, suspension, reactivation; organization/user views and platform counts |
| RBAC | Runtime groups; fixed permission catalog; union of group and direct grants; super-admin implicit rights; next-request permission changes; strict tenant scoping |
| CAT | Categories, organization-unique SKU, products/images, batches, buyer-to-seller product lineage, marketplace search and batch trace |
| INV | Warehouses/locations; product/batch/location balances; immutable movement ledger; no negative stock; transfers; reorder/expiry alerts |
| ORD | One seller per order; customer cart split by retailer; server-side trade/product/price/VAT/unit/MOQ checks; idempotency; immutable status history |
| SHP | Shipment during processing; assignment/self-delivery; dispatch/delivery/tracking/photo; buyer receipt confirmation |
| PAY | FULL/ADVANCE/CREDIT; cash/QR; proof; partial payments; credit limits/due dates; pair ledger; credit notes |
| CHAT | Per-order and pre-order conversations; real-time messages; cursor history; controlled attachments; MongoDB |
| NOTIF | In-app notifications and WebSocket updates; 90-day retention; selected email events |
| DASH | Organization sales/purchases/orders/products/stock/receivables/payables; platform counts; read-model freshness up to 60 seconds |
| RPT | PDF/Excel exports, background jobs, 24-hour links, 100k row cap, invoice and delivery note |
| FILE | Signature-verified uploads; purpose-specific types and size limits; image re-encoding; signed URLs |
| AUD | Immutable actor/time/IP/old/new audit; one-year minimum; search and cursor pagination |
| LIST | Whitelisted sort/filter, bounded pagination, cursor pagination for append-only lists, indexed search |
| PROD | Versioned BOM, own/purchased inputs, input reservation, production consumption/output batch, wastage and lineage |
| PRICE/UNIT/EXP | Unit conversions, unit prices, quantity tiers, discounts, MOQ/order step, server price snapshot, FEFO and expiry enforcement |
| APPR | Optional internal approvals; requester cannot approve own request; held orders/adjustments; audited decisions |
| RET | Post-receipt return requests, decisions, pickup, return stock/damage movements, credit notes/refunds |
| CUST | Nepali addresses, persistent multi-retailer cart, reviews/ratings/replies/moderation, order history |
| MAIL | Verification/reset/order/credit/approval emails; provider interface; queued retries, rate limits and templates |

## 4. Order lifecycle

`Pending → Approved → Processing → Shipped → Received → Completed`

- Seller may reject Pending, Approved or Processing with a reason.
- Buyer/customer may cancel Pending, Approved or Processing with a reason; not after Shipped.
- Processing requires confirmed advance where applicable and atomic stock reservation.
- Dispatch consumes reservation and writes `SHIPMENT_OUT`.
- Receipt writes buyer `RECEIPT_IN` and product lineage for organization buyers; customers do not receive inventory.
- FULL/ADVANCE completes after full payment; CREDIT completes on receipt and remains in the ledger.
- Rejected, Cancelled and Completed are final.
- Each transition validates current state and actor permission, then atomically persists state history and audit data. External notifications run after commit through reliable jobs/outbox.

## 5. Security and data rules

- Access tokens: 15 minutes, asymmetric signing.
- Refresh tokens: 7 days, rotate on every use; reuse revokes the family; secure HttpOnly SameSite=Strict cookie.
- Argon2id password hashing.
- Strict Zod validation; reject unknown fields.
- Permission check on every protected route.
- Tenant scope derives from verified token/request context, never client-supplied organization IDs.
- Rate limits; parameterized queries; upload signature validation; CSP/security headers/CORS allowlist; redacted logs; secrets from environment.
- Idempotency/concurrency safety for stock, order, payment and approval operations.
- Money `NUMERIC(14,2)`; integer quantities; UUID IDs; UTC timestamps; Nepal address reference data.
- API prefix `/api/v1`; problem-details errors with correlation ID; health and metrics endpoints.
- List endpoint target: p95 under 500 ms at 100k rows.
- Strong consistency for stock/order state; analytics/search projections may lag by up to 60 seconds.

These are requirements, not a statement that every item is already implemented. In particular, the current password hasher is `bcryptjs`; Argon2id remains an open gap documented in `update.md`.

## 6. Version 1 exclusions

Payment gateways, GPS tracking, accounting/tax filing, external ERP links, native mobile apps, SMS, delivery fees/area rules, subscription billing, demand forecasting and Nepali UI language.

## 7. Assumptions to keep visible

The source labels A1–A10 as assumptions, including one organization per user, VAT handling, cancellation boundary, delivery-user membership, platform-admin read-only access, integer quantities/conversions, Kathmandu timezone display, credit due-date basis and customer email verification. Do not silently convert assumptions into confirmed requirements. Record owner decisions in `update.md`.

## 8. Package manager

Use **pnpm v12.18.0** with pnpm workspaces. Keep one root `pnpm-lock.yaml` and `pnpm-workspace.yaml`. Do not mix npm/yarn installation workflows or competing lockfiles.

## 9. Modular-monolith boundaries

Logical modules inside one backend application:
- Authentication and identity
- Organizations and RBAC
- Catalog and pricing
- Inventory and production
- Orders, payments and returns
- Shipments
- Communication (chat, notifications, email)
- Files
- Audit
- Dashboard and reports

Each module exposes application-service interfaces and owns its business rules/data access. Other modules must not casually import private repositories or write directly to another module's tables. Coordinate multi-domain use cases through application services and PostgreSQL transactions. Use an outbox/worker for reliable post-commit work. These are not independently deployed services.

## 10. Acceptance baseline

A feature is complete only when it includes authorization/tenant checks, strict validation, transactional persistence and concurrency handling where needed, audit/history for sensitive changes, relevant tests, and updated API/project documentation.
