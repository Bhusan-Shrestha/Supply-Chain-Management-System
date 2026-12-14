# SCMS — Supply Chain Management System

## Overview

SCMS (Supply Chain Management System) is a modular monolith application for managing supply chain operations across organizations. It supports organizations at different tiers (manufacturers, wholesalers, retailers) trading goods along the supply chain with inventory tracking, order tracking, chat and notifications.

Live: https://scms.bhusanshrestha.com.np

## Architecture

Three tiers: a Next.js front end, one Express 5 API, and PostgreSQL (business data) with MongoDB (chat messages, notifications, order events). Diagram, roles and trade rules: [docs/SCMS_TECHNOLOGY_ARCHITECTURE.md](./docs/SCMS_TECHNOLOGY_ARCHITECTURE.md).

## Local Development

### Prerequisites
- **Node.js 22+** and **pnpm**
- Docker and Docker Compose (for local development)

### 1. Install

```bash
pnpm install
```

### 2. Configure the environment

Copy the example environment files:

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Edit the values as needed for your environment.
The database and storage credentials in `.env` and `backend/.env` must match; Compose requires them and binds published ports to localhost only.
Demo accounts are disabled by default. To seed them for local development, set `SEED_DEMO_USERS=true` and choose a unique `DEMO_USER_PASSWORD`.
For production, set `JWT_SECRET` to a unique secret of at least 32 characters; the development example secret is rejected in production.

### 3. Start local services

```bash
docker compose --env-file .env up -d --build
```

This starts the local-only development stack:
- **PostgreSQL** (port 5432)
- **MongoDB** (port 27017)
- **Object storage** (ports 9000, 9001)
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
├── docs/                    # Architecture, endpoints, accounts, deployment
└── docker-compose.yml       # Local development services
```

## API

All endpoints are used by the web app. The full list with the permission each needs is in [docs/endpoints.md](./docs/endpoints.md) (generated from the route files).

Main areas: sign in and sessions, organizations and profile, catalog (products, item types, categories, batches, price tiers), inventory and stock reservations, orders (cart, status flow, claims, returns), shipments, production and bills of materials, notifications, chat, reports (PDF and Excel exports), reference data and addresses.

Rules worth knowing:
- Who may sell to whom is fixed (manufacturer to manufacturer or wholesaler, wholesaler to wholesaler or retailer). There is no API to change it; `GET /api/v1/trade-rules` only lists it.
- Manufacture date is required on every product. Expiry date is required only for item types that expire (Food, Medicine ...). Item types live in the database; each organization can add its own.
- Creating a batch also receives its quantity into stock. Receiving an order moves stock from the seller to the buyer.
- Notifications are removed automatically after 90 days.

## Demo data and checks

Both scripts talk to the running app through HTTP only (nothing runs inside the backend):

```bash
# Fill the app with a realistic supply chain: products, BOMs, production, price tiers,
# orders in every status, shipments, a claim, a return, a review and reports.
# Safe to run again (products are found by SKU, orders use fixed idempotency keys).
node scripts/seed-demo.mjs          # or: pnpm seed:demo

# Check the running stack end to end: every API area, tenant boundaries, exports and page URLs.
node scripts/smoke-test.mjs
```

Options: `SEED_BASE_URL` (default `http://localhost:3000`) and `SEED_PASSWORD` (the demo users' password, default `Demo-Pass-123!`). Demo logins: `manufacturer@scms.test`, `wholesaler@scms.test`, `retailer@scms.test`.
The login endpoint allows 10 tries a minute per IP, so wait a minute between repeated smoke runs.

## Deployment

See [docs/deployment.md](./docs/deployment.md) for the free hosting setup.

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