# SCMS Technology Architecture — Modular Monolith

> Based on the supplied SCMS technology/service-design document, Draft 0.1, 9 October 2026.
> This revision replaces the eleven-deployable-app microservice design with one modular monolith backend.

## 1. Architecture decision

Build and deploy one Express backend application with internal domain modules. The frontend remains a separate web application. Do not create independently deployed backend services, an API gateway service, per-service package manifests or a service template.

A modular monolith is not a single giant controller. Keep clear domain boundaries, explicit interfaces, and controlled ownership. This reduces deployment and distributed-transaction overhead while retaining the option to extract a module later if evidence justifies it.

## 2. Technology stack

| Concern | Choice |
|---|---|
| Runtime | Node.js 22+ |
| Backend language | TypeScript (ES modules) |
| HTTP | Express 5 |
| Validation | Zod |
| ORM | Raw SQL with `pg` pool (parameterized queries; no ORM abstraction) |
| Primary database | One PostgreSQL database for transactional business data |
| Document database | MongoDB for chat/message history and selected document-oriented communication data |
| Cache/ephemeral state | Redis |
| Background jobs | Worker process from the same codebase; RabbitMQ only if justified by durable workload needs |
| Realtime | Socket.IO; Redis adapter when multiple app instances run |
| Email | Nodemailer provider interface; Mailpit locally |
| Files | MinIO via S3 API; `sharp` and `file-type` added as dependencies for image re-encoding |
| Security | Argon2id, `jsonwebtoken` JWT (HS256) |
| API contracts | OpenAPI 3.0.3 spec (`docs/openapi.json`) aligned with Zod schemas |
| Exports | `exceljs`, `pdfmake` |
| Observability | `pino`, `prom-client` |
| Testing | Vitest, Supertest |
| Package manager | **pnpm v12.18.0**, pnpm workspaces |
| Frontend | Next.js App Router, TypeScript, Tailwind, shadcn/ui, TanStack Query, React Hook Form + Zod resolver, Socket.IO client |

**Language decision:** the source architecture selected strict TypeScript.

This is the target architecture. The current backend still uses `bcryptjs` for password hashing; Argon2id remains an open implementation gap recorded in `docs/update.md`.

## 3. Package-manager policy

- Required version: **pnpm v12.18.0**.
- Use `pnpm-workspace.yaml` and one root `pnpm-lock.yaml`.
- Use pnpm for install, scripts, tests and builds.
- Do not run `npm install`/`yarn install` or generate `package-lock.tson`/`yarn.lock`.
- Do not add Turborepo unless explicitly approved and justified by the actual repository.

## 4. Deployment shape

- One backend application artifact; multiple identical instances may run horizontally.
- One frontend application.
- PostgreSQL is authoritative for transactional business records.
- MongoDB is for chat/message history and selected document-oriented communication data, not core order/stock/payment truth.
- Redis is cache and ephemeral coordination, not business-record storage.
- MinIO stores file objects; PostgreSQL stores metadata, ownership, purpose and object references.
- Background jobs run from the same codebase using a worker entry point/process, not separate business microservices.
- Reverse proxy, TLS and deployment topology are documented separately.

## 5. Required backend folder structure

`backend/src/` is the backend source root. `public/`, `samples/`, `src/`, `server.ts`, `package.json` and `.env` sit at the backend project root.

```text
backend/
├── src/
│   ├── config/             Configuration loading/validation (index.ts)
│   ├── db/                 PostgreSQL, MongoDB, Redis clients and startup migrations
│   ├── middleware/         Auth, logging, error handling, rate limiting, IP restriction, API versioning
│   ├── models/             Data access layer (raw SQL queries per domain)
│   ├── controllers/        Request handlers (business logic, delegates to models)
│   ├── routes/             Express routers (thin, delegate to controllers)
│   ├── services/           Business logic services (outbox, export)
│   ├── socket/             Socket.IO server
│   ├── utils/              Crypto, JWT, logger, camel-case helpers, TOTP
│   ├── app.ts              App builder with all module routes
│   └── server.ts           Entry point (migrations, development demo seed, database clients and HTTP server)
├── migrations/             SQL migration files
├── Dockerfile              Backend production image
├── .env.example            Backend environment template
└── package.json            Backend dependencies
```

Keep this structure. Add domain modules under `app/modules/` as implementation proceeds, for example:

```text
app/modules/<module>/
├── <Module>.routes.ts
├── <Module>.controller.ts
├── <Module>.service.ts
├── <Module>.repository.ts
├── <Module>.schema.ts
├── <Module>.policy.ts
└── tests/
```

Possible modules: `auth`, `organizations`, `users-and-access`, `catalog`, `inventory`, `orders`, `payments`, `shipments`, `communication`, `files`, `audit`, `reports`. Add files only when they have a clear responsibility. Controllers stay thin; business rules belong in services/domain logic; database access belongs in repositories.

## 6. Module ownership

| Module | Responsibility |
|---|---|
| auth | Credentials, login, refresh-token families, lockout, verification/reset |
| organizations | Profiles, approvals, suspension/reactivation |
| users-and-access | Users, groups, permission catalog, grants, effective permissions and tenant context |
| catalog | Categories, products, SKUs, units, pricing, discounts, batches, lineage, reviews and search |
| inventory | Warehouses, locations, balances, immutable ledger, reservations, FEFO, reorder/expiry, BOM and production |
| orders | Carts, order creation, lifecycle/state machine, status history and orchestration |
| payments | Terms, QR records, proof, partial payments, credit limits, ledger and credit notes |
| shipments | Shipment creation, assignment, dispatch, delivery, tracking and receipt |
| communication | Chat, notifications, email and Socket.IO |
| files | Upload policy, signature/type/size checks, image re-encoding and signed URLs |
| audit | Immutable audit records and search |
| dashboard-and-reports | Dashboard queries/read models, exports, invoices and delivery notes |

Each module owns its tables and model methods. Other modules call its public controller interface, not private model methods. Use a single PostgreSQL transaction for operations that must change multiple modules' data atomically.

## 7. Request and permission path

`Browser → Express app → request ID/correlation middleware → authentication → request context → permission/tenant policy → Zod validation → controller → model → database`

There is no gateway service. Express middleware performs request IDs, rate limiting and authentication. JWT validation and authorization run on every protected request. Organization scope derives from verified token context, never client input. Platform super-admin reads of organization business data are read-only and audited.

Order, inventory, and shipment queries must apply that verified tenant context in the database query, including ID-based reads and mutations. Platform-wide access is explicit and limited to platform administrators.

## 8. Database and transaction strategy

### PostgreSQL
Use one PostgreSQL database with raw SQL migrations in `migrations/` and clear table/module ownership. Use transactions for atomic business operations. Lock stock rows in stable ID order. Enforce invariants with database constraints and unique indexes. Money is `NUMERIC(14,2)`; store UTC timestamps.

### MongoDB
Use for chat/message history and explicitly document-oriented communication data. Do not make it a second source of truth for orders, inventory or payments. Keep authoritative audit records transactionally consistent in PostgreSQL unless an explicitly approved design says otherwise.

### Redis
Use for cache, rate limiting, ephemeral Socket.IO coordination and short-lived state. Never use Redis alone to record payments, stock movements, order transitions or audit events.

## 9. Order workflow inside the monolith

1. Create: validate trade eligibility, products and server-calculated price; persist Pending order and immutable price snapshot.
2. Approve: validate seller permission, optional approval policy and credit limit.
3. Process: verify required advance and reserve stock atomically.
4. Reserve: inventory module locks balance rows in stable ID order, applies FEFO unless batches were selected, and writes reservations.
5. On success, transition to Processing and create shipment in the same transaction where practical.
6. Dispatch: record dispatch, consume reservation and write `SHIPMENT_OUT`.
7. Receive: record buyer receipt and `RECEIPT_IN` plus lineage for organization buyers; customer receipts do not create inventory.
8. Complete: FULL/ADVANCE after full payment; CREDIT on receipt.

Rejection/cancellation releases reservations. Each transition validates state, actor permission and required reason; status history and audit data are persisted atomically.

## 10. Background jobs and reliable events

Start with a worker process from the same backend codebase for email, exports, cleanup and notifications. For important post-commit work:
- Write an outbox row in the same PostgreSQL transaction as the business change.
- Worker claims and processes pending rows.
- Jobs are idempotent and track retry/completion state.
- Use bounded retries and a failed-job/dead-letter strategy.
- Never publish before the business transaction commits.

RabbitMQ is optional. Add it only when a concrete workload/operational need justifies it, not to imitate microservices.

## 11. API, errors and observability

- API prefix `/api/v1`.
- Problem-details errors include correlation ID.
- OpenAPI remains aligned with Zod/API contracts.
- `pino` structured logs redact passwords, tokens, secrets and sensitive personal data.
- `prom-client` metrics and health/readiness endpoints.
- Correlation IDs flow through requests, jobs and audit records.
- Never expose stack traces or internal database errors to clients.

## 12. Testing

Unit tests cover trade rules, permissions, order state machine, pricing, conversions and FEFO. Integration tests use PostgreSQL and other required dependencies. Concurrency tests cover stock reservations, idempotency, payments and approvals. API tests use Supertest. End-to-end tests cover manufacturer → wholesaler → retailer → customer trade. Run tests continuously.

## 13. Architecture guardrails

Prevent monolith coupling through module ownership and service interfaces. Keep transactions short. Use outbox/idempotency for reliable post-commit work. Keep app instances stateless where possible. Extract a module only when independent scaling, team ownership or deployment needs are demonstrated.
