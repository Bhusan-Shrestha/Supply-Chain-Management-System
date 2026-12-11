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
| Reports | Excel files with exceljs, PDF files with pdfmake; built at request time and stored in MinIO |
| Email | Nodemailer provider interface; Mailpit locally |
| Security | Argon2id, `jsonwebtoken` JWT (HS256) |
| API contracts | OpenAPI 3.0.3 spec (`docs/openapi.json`) aligned with Zod schemas |
| Exports | `exceljs`, `pdfmake` |
| Observability | `pino`, `prom-client` |
| Testing | Vitest, Supertest |
| Package manager | **pnpm v12.18.0**, pnpm workspaces |
| Frontend | Next.js App Router, TypeScript, Tailwind, shadcn/ui, TanStack Query, React Hook Form + Zod resolver |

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
- There is no separate worker process. Reports are small, so they are built inside the request. If reports grow, add a queue then.
- Reverse proxy, TLS and deployment topology are documented separately.

## 5. Required backend folder structure

`backend/src/` is the backend source root. `public/`, `samples/`, `src/`, `server.ts`, `package.json` and `.env` sit at the backend project root.

```text
backend/
├── src/
│   ├── config/             Configuration loading/validation (index.ts)
│   ├── db/                 PostgreSQL, MongoDB clients and startup migrations
│   ├── middleware/         Auth, logging, error handling, rate limiting, API versioning
│   ├── models/             Data access layer (raw SQL queries per domain)
│   ├── controllers/        Request handlers (business logic, delegates to models)
│   ├── routes/             Express routers (thin, delegate to controllers)
│   ├── services/           Business logic services (report generation)
│   ├── socket/             Socket.IO server
│   ├── utils/              Crypto, JWT, logger, camel-case helpers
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
| organizations | Profiles. An organization is verified when it registers; there is no platform approval step |
| users-and-access | Users, permission catalog, grants, effective permissions and tenant context |
| catalog | Categories, products, SKUs, units, pricing, discounts, batches, lineage, reviews and search |
| inventory | Balances per product, immutable ledger, reservations, FEFO, expiry, BOM and production (no warehouses) |
| orders | Carts, order creation, lifecycle/state machine, status history and orchestration |
| shipments | Shipment creation, assignment, dispatch, delivery, tracking and receipt |
| communication | Chat, notifications, email |
| audit | Immutable audit records and search |
| dashboard-and-reports | Dashboard queries/read models, exports, invoices and delivery notes |

Each module owns its tables and model methods. Other modules call its public controller interface, not private model methods. Use a single PostgreSQL transaction for operations that must change multiple modules' data atomically.

## 7. Request and permission path

`Browser → Express app → request ID/correlation middleware → authentication → request context → permission/tenant policy → Zod validation → controller → model → database`

There is no gateway service. Express middleware performs request IDs, rate limiting and authentication. JWT validation and authorization run on every protected request. Organization scope derives from verified token context, never client input. Platform-wide access is explicit and limited to organization administrators.

Order, inventory, and shipment queries must apply that verified tenant context in the database query, including ID-based reads and mutations. Platform-wide access is explicit and limited to platform administrators.

## 8. Database and transaction strategy

### PostgreSQL
Use one PostgreSQL database with raw SQL migrations in `migrations/` and clear table/module ownership. Use transactions for atomic business operations. Lock stock rows in stable ID order. Enforce invariants with database constraints and unique indexes. Money is `NUMERIC(14,2)`; store UTC timestamps.

### MongoDB
Use for chat/message history and explicitly document-oriented communication data. Do not make it a second source of truth for orders, inventory or payments. Keep authoritative audit records transactionally consistent in PostgreSQL unless an explicitly approved design says otherwise.

## 9. Order workflow inside the monolith

1. Create: validate trade eligibility, products and server-calculated price; persist Pending order and immutable price snapshot.
2. Approve: validate seller permission (the seller approves or rejects).
3. Process: verify required advance and reserve stock atomically.
4. Reserve: inventory module locks balance rows in stable ID order, applies FEFO unless batches were selected, and writes reservations.
5. On success, transition to Processing and create shipment in the same transaction where practical.
6. Dispatch: record dispatch, consume reservation and write `SHIPMENT_OUT`.
7. Receive: record buyer receipt and `RECEIPT_IN` plus lineage for organization buyers; customer receipts do not create inventory.
8. Complete: FULL/ADVANCE after full payment; CREDIT on receipt.

Rejection/cancellation releases reservations. Each transition validates state, actor permission and required reason; status history and audit data are persisted atomically.

## 10. Side effects and reports

- Order status changes are saved with their history in one PostgreSQL transaction. Order events are also written to MongoDB (best effort, a failure is logged and does not undo the order).
- Email (verification, password reset) is sent in the request. A failed send is logged and never blocks sign-up.
- Reports (orders, inventory) are built in the request with exceljs (Excel) or pdfmake (PDF), stored in MinIO and downloaded through `GET /api/v1/exports/:id/download`, which checks the caller's organization.
- Order creation uses an idempotency key scoped to the user, and order numbers come from a database sequence.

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

Prevent monolith coupling through module ownership and service interfaces. Keep transactions short. Use a transaction/idempotency for reliable post-commit work. Keep app instances stateless where possible. Extract a module only when independent scaling, team ownership or deployment needs are demonstrated.
