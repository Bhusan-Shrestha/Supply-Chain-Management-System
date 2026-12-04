# SCMS — Supply Chain Management System

## Overview

SCMS (Supply Chain Management System) is a modular monolith application for managing supply chain operations across organizations. It supports organizations at different tiers (manufacturers, wholesalers, retailers) trading goods along the supply chain with full auditability, inventory tracking, and real-time communication.

## Architecture

**Backend:** Express 5 modular monolith with:
- Raw SQL (pg pool) over PostgreSQL — transactional business data
- MongoDB — chat/messages and communication data
- Redis — cache and ephemeral state
- MinIO — file object storage
- Socket.io — real-time WebSocket communication (chat rooms)

**Frontend:** Next.js App Router with TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, React Hook Form + Zod.

**Architecture decisions (ADR):**
- ADR-001: Modular monolith (not microservices)
- ADR-002: Domain boundaries under `app/modules/` with explicit interfaces
- ADR-003: PostgreSQL source of truth for transactional data
- ADR-004: Redis not source of truth for stock/orders/payments/audit
- ADR-008: RabbitMQ optional (not required for operation)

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
- **Redis** (port 6379)
- **Mailpit** (SMTP: 1025, Web UI: 8025)
- **MinIO** (S3 API: 9000, Console: 9001)
- **Backend** (port 4000)
- **Frontend** (port 3000)

### 4. Access the application

- **Frontend:** http://localhost:3000
- **Mailpit UI:** http://localhost:8025
- **MinIO Console:** http://localhost:9001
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
- `POST /api/v1/auth/login` - Sign in; may return a 2FA challenge
- `POST /api/v1/auth/2fa-verify` - Complete login with a password-bound 2FA challenge
- `POST /api/v1/auth/register/organization` - Register organization
- `POST /api/v1/auth/register/customer` - Register customer
- `POST /api/v1/auth/verify-email` - Verify email
- `POST /api/v1/auth/request-verify-email` - Request verification email
- `POST /api/v1/auth/forgot-password` - Request password reset
- `POST /api/v1/auth/reset-password` - Reset password
- `POST /api/v1/auth/logout` - Logout

### Organizations
- `GET /api/v1/organizations` - List organizations
- `POST /api/v1/organizations/register` - Register organization (pending approval)
- `GET /api/v1/organizations/:id` - Get organization
- `POST /api/v1/organizations/:id/suspend` - Suspend organization
- `POST /api/v1/organizations/:id/reactivate` - Reactivate organization

### Inventory
- `GET /api/v1/warehouses` - List warehouses
- `POST /api/v1/warehouses` - Create warehouse
- `GET /api/v1/stock/balances` - List stock balances
- `POST /api/v1/stock/movements` - Record stock movement
- `GET /api/v1/stock/transfers` - List recorded stock transfers
- `POST /api/v1/stock/transfers` - Transfer stock between warehouses
- `POST /api/v1/stock/allocate/fefo` - FEFO allocation
- `POST /api/v1/stock/reservations` - Create stock reservation
- `POST /api/v1/stock/reservations/:id/release` - Release reservation

### Orders
- `GET /api/v1/orders` - List orders
- `POST /api/v1/orders` - Create order
- `GET /api/v1/orders/:id` - Get order
- `POST /api/v1/orders/:id/reopen` - Reopen order

### Chat
- `GET /api/v1/chat/messages` - Get chat messages
- `POST /api/v1/chat/messages` - Send message

See `docs/openapi.json` for the complete API specification.

## Testing

```bash
# Run all tests
pnpm test

# Run backend tests only
pnpm --filter scms-backend exec vitest run

# Run frontend tests only
pnpm exec vitest run --project web
```

This repository is configured for local development. It does not include CI/CD
pipelines or production deployment automation.

