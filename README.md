# SCMS — Supply Chain Management System

## Overview

SCMS (Supply Chain Management System) is a modular monolith application for managing supply chain operations across organizations. It supports organizations at different tiers (manufacturers, wholesalers, retailers) trading goods along the supply chain with full auditability, inventory tracking, and real-time communication.

## Architecture

**Backend:** Express 5 modular monolith with:
- Raw SQL (pg pool) over PostgreSQL — transactional business data
- MongoDB — chat/messages and communication data

**Frontend:** Next.js App Router with TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, React Hook Form + Zod.

**Architecture decisions (ADR):**
- ADR-001: Modular monolith (not microservices)
- ADR-002: Domain boundaries under `app/modules/` with explicit interfaces
- ADR-003: PostgreSQL source of truth for transactional data

## Local Development

### Prerequisites
- **pnpm v12.18.0**
- Docker and Docker Compose (for local development)

### 1. Install

```powershell
pnpm install
```

### 2. Configure the environment

Copy the example environment files:

```powershell
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Edit the values as needed for your environment.
Set unique database, cache, storage and JWT credentials in `backend/.env`; Compose requires them and binds published ports to localhost only.
Demo accounts are disabled by default. To seed them for local development, set `SEED_DEMO_USERS=true` and choose a unique `DEMO_USER_PASSWORD`.
For production, set `JWT_SECRET` to a unique secret of at least 32 characters; the development example secret is rejected in production.

### 3. Start local services

```bash
docker compose --env-file backend/.env up -d
```

This starts the local-only development stack:
- **PostgreSQL** (port 5432)
- **MongoDB** (port 27017)
- **Mailpit** (SMTP: 1025, Web UI: 8025)
- **Backend** (port 4000)
- **Frontend** (port 3000)

### 4. Access the application

- **Frontend:** http://localhost:3000
- **Mailpit UI:** http://localhost:8025
- The backend applies SQL migrations at startup. Demo accounts are seeded only when explicitly enabled for development. See [docs/credentials.md](./docs/credentials.md).

## Project Structure

```
scms/
├── backend/                 # Express 5 API and PostgreSQL migrations
├── frontend/                # Next.js App Router application
├── packages/schemas/        # Shared Zod schemas
├── docs/                    # Requirements, architecture, API spec, project updates
└── docker-compose.yml       # Local development services
```

## API Endpoints

### Authentication
- `POST /api/v1/auth/login` - Sign in; returns an access token
- `POST /api/v1/auth/refresh` - Refresh access token using refresh token
- `POST /api/v1/auth/logout` - Logout
- `POST /api/v1/auth/verify-email` - Verify email
- `POST /api/v1/auth/request-verify-email` - Request verification email
- `POST /api/v1/auth/forgot-password` - Request password reset
- `POST /api/v1/auth/reset-password` - Reset password
- `POST /api/v1/auth/register/organization` - Register organization

### Organizations
- `GET /api/v1/organizations` - List organizations (own org only)
- `GET /api/v1/organizations/:id` - Get organization details
- `PUT /api/v1/organizations/:id` - Update organization
- `POST /api/v1/organizations/register` - Register organization (pending approval)
- `POST /api/v1/organizations/:id/decision` - Approve/reject own organization
- `POST /api/v1/organizations/:id/suspend` - Suspend own organization
- `POST /api/v1/organizations/:id/reactivate` - Reactivate own organization

### Trade Rules
- `GET /api/v1/trade-rules` - List trade rules
- `POST /api/v1/trade-rules` - Create trade rule
- `PATCH /api/v1/trade-rules/:id` - Enable or disable a trade rule (`{ "allowed": boolean }`)
- `GET /api/v1/trade-rules/check` - Check if trade is allowed between org types

### Inventory
- `GET /api/v1/warehouses` - List warehouses
- `POST /api/v1/warehouses` - Create warehouse
- `GET /api/v1/warehouses/:id` - Get warehouse details
- `GET /api/v1/stock/balances` - List stock balances
- `POST /api/v1/stock/movements` - Record stock movement
- `GET /api/v1/stock/transfers` - List recorded stock transfers
- `POST /api/v1/stock/transfers` - Transfer stock between warehouses
- `POST /api/v1/stock/allocate/fefo` - FEFO allocation
- `POST /api/v1/stock/reservations` - Create stock reservation
- `GET /api/v1/stock/reservations` - List reservations
- `POST /api/v1/stock/reservations/:id/release` - Release reservation
- `GET /api/v1/stock/near-expiry` - List near-expiry batches
- `GET /api/v1/inventory` - Organization inventory summary

### Orders
- `GET /api/v1/orders` - List orders
- `GET /api/v1/orders/seller` - List orders by seller
- `GET /api/v1/orders/buyer` - List orders by buyer
- `POST /api/v1/orders` - Create order
- `GET /api/v1/orders/:id` - Get order
- `GET /api/v1/orders/:id/tracking` - Get order tracking details
- `POST /api/v1/orders/:id/reopen` - Reopen order
- `POST /api/v1/orders/:id/approve` - Approve order
- `POST /api/v1/orders/:id/reject` - Reject order
- `POST /api/v1/orders/:id/cancel` - Cancel order
- `POST /api/v1/orders/:id/process` - Process order
- `POST /api/v1/orders/:id/ship` - Ship order
- `POST /api/v1/orders/:id/receive` - Receive order
- `POST /api/v1/orders/:id/complete` - Complete order

### Cart
- `GET /api/v1/cart` - Get cart
- `POST /api/v1/cart` - Create cart
- `POST /api/v1/cart/lines` - Add cart line
- `DELETE /api/v1/cart/lines/:productId` - Remove cart line
- `DELETE /api/v1/cart` - Clear cart

### Users (organization only)
- `GET /api/v1/users` - List users in organization
- `GET /api/v1/users/:id` - Get user details
- `PUT /api/v1/users/:id` - Update user
- `POST /api/v1/users/:id/deactivate` - Deactivate user
- `POST /api/v1/users/:id/activate` - Activate user
- `POST /api/v1/users/:id/permissions` - Set user permissions

### Me (current user)
- `GET /api/v1/me` - Get current user profile
- `PUT /api/v1/me` - Update current user profile
- `POST /api/v1/me/password` - Change password

### Products & Catalog
- `GET /api/v1/products` - List products
- `POST /api/v1/products` - Create product
- `GET /api/v1/products/:id` - Get product details
- `PUT /api/v1/products/:id` - Update product
- `DELETE /api/v1/products/:id` - Delete product
- `GET /api/v1/categories` - List categories
- `POST /api/v1/categories` - Create category
- `GET /api/v1/price-tiers` - List price tiers
- `POST /api/v1/price-tiers` - Create price tier
- `POST /api/v1/price-quote` - Server-calculated price quote
- `GET /api/v1/batches` - List batches
- `POST /api/v1/batches` - Create batch
- `GET /api/v1/batches/:id/trace` - Trace batch lineage
- `GET /api/v1/products/:productId/images` - List product images
- `POST /api/v1/products/:productId/images` - Upload product image
- `DELETE /api/v1/products/images/:imageId` - Delete product image
- `POST /api/v1/products/images/:imageId/primary` - Set primary image

### Shipments
- `GET /api/v1/shipments` - List shipments
- `POST /api/v1/shipments` - Create shipment
- `GET /api/v1/shipments/:id` - Get shipment details
- `POST /api/v1/shipments/:id/assign` - Assign shipment
- `POST /api/v1/shipments/:id/dispatch` - Dispatch shipment
- `POST /api/v1/shipments/:id/deliver` - Deliver shipment
- `POST /api/v1/shipments/:id/return` - Return shipment

### Claims & Returns
- `GET /api/v1/claims` - List claims
- `GET /api/v1/claims/:id` - Get claim details
- `POST /api/v1/claims` - Create claim
- `POST /api/v1/claims/:id/decide` - Decide claim
- `GET /api/v1/returns` - List returns
- `GET /api/v1/returns/:id` - Get return details
- `POST /api/v1/returns` - Create return
- `POST /api/v1/returns/:id/decide` - Decide return
- `POST /api/v1/returns/:id/request-pickup` - Request pickup
- `POST /api/v1/returns/:id/complete-pickup` - Complete pickup
- `POST /api/v1/returns/:id/return-stock` - Return stock
- `POST /api/v1/returns/:id/issue-credit-note` - Issue credit note

### Credit Notes
- `GET /api/v1/credit-notes` - List credit notes
- `GET /api/v1/credit-notes/:id` - Get credit note details
- `POST /api/v1/credit-notes` - Create credit note

### Reference Data (Nepal)
- `GET /api/v1/reference/provinces` - List provinces
- `GET /api/v1/reference/districts` - List districts
- `GET /api/v1/reference/local-levels` - List local levels
- `GET /api/v1/reference/marketplace` - List marketplace products

### Addresses
- `GET /api/v1/addresses` - List addresses
- `POST /api/v1/addresses` - Create address
- `GET /api/v1/addresses/:id` - Get address details
- `PUT /api/v1/addresses/:id` - Update address
- `DELETE /api/v1/addresses/:id` - Delete address

### Discounts
- `GET /api/v1/discounts` - List discounts
- `GET /api/v1/discounts/:id` - Get discount details
- `POST /api/v1/discounts` - Create discount
- `PUT /api/v1/discounts/:id` - Update discount
- `DELETE /api/v1/discounts/:id` - Delete discount

### BOMs & Production
- `GET /api/v1/boms` - List BOMs
- `GET /api/v1/boms/:id` - Get BOM details
- `POST /api/v1/boms` - Create BOM
- `PUT /api/v1/boms/:id` - Update BOM
- `DELETE /api/v1/boms/:id` - Delete BOM
- `GET /api/v1/production` - List production runs
- `GET /api/v1/production/:id` - Get production run details
- `POST /api/v1/production` - Run production

### Approvals
- `GET /api/v1/approval-rules` - List approval rules
- `POST /api/v1/approval-rules` - Create approval rule
- `GET /api/v1/approval-requests` - List approval requests
- `GET /api/v1/approval-requests/:id` - Get approval request details
- `POST /api/v1/approval-requests` - Create approval request
- `POST /api/v1/approval-requests/:id/decision` - Decide approval request

### File Uploads
- `POST /api/v1/files/upload/prepare` - Prepare upload (get presigned URL)
- `POST /api/v1/files/upload/:id/confirm` - Confirm upload
- `GET /api/v1/files/:id/url` - Get download URL
- `DELETE /api/v1/files/:id` - Delete file

### Notifications
- `GET /api/v1/notifications` - List notifications
- `POST /api/v1/notifications` - Create notification
- `POST /api/v1/notifications/:id/read` - Mark as read

### Dashboards & Exports
- `GET /api/v1/dashboards` - List dashboard snapshots
- `POST /api/v1/dashboards` - Create dashboard snapshot
- `GET /api/v1/dashboards/organization` - Organization dashboard metrics
- `GET /api/v1/exports` - List export jobs
- `POST /api/v1/exports` - Create export job
- `GET /api/v1/exports/:id` - Get export job details
- `POST /api/v1/exports/:id/process` - Process export job

### Reviews
- `GET /api/v1/reviews` - List reviews
- `POST /api/v1/reviews` - Create review
- `POST /api/v1/reviews/:id/reply` - Reply to review

### Audit
- `GET /api/v1/audit-events` - List audit events
- `GET /api/v1/audit-events/:id` - Get audit event details
- `POST /api/v1/audit-events` - Create audit event
- `GET /api/v1/audit-events/stats` - Audit statistics

### Maintenance
- `POST /api/v1/maintenance/email/process` - Process email jobs
- `GET /api/v1/maintenance/email/failed` - List failed email jobs
- `POST /api/v1/maintenance/email/failed/:id/retry` - Retry failed job
- `POST /api/v1/maintenance/cleanup/notifications` - Cleanup old notifications
- `POST /api/v1/maintenance/cleanup/audit-events` - Cleanup old audit events
- `POST /api/v1/maintenance/outbox/process` - Process outbox events

### Tracking
- `GET /api/v1/tracking/search` - Search order/batch by number or code

### Health & Metrics (public)
- `GET /health` - Health check
- `GET /health/live` - Liveness check
- `GET /health/ready` - Readiness check
- `GET /metrics` - Prometheus metrics
- `GET /api/v1/health` - API health check
- `GET /api/v1/health/live` - API liveness check
- `GET /api/v1/health/ready` - API readiness check
- `GET /api/v1/metrics` - API metrics

See `docs/endpoints.md` for the complete API reference with permissions.

## Testing

```bash
# Run all tests
pnpm test

# Run backend tests only
pnpm --filter scms-backend exec vitest run

# Run frontend tests only
pnpm exec vitest run --project web
```

This repository is configured for local development. It does not include CI/CD pipelines or production deployment automation.