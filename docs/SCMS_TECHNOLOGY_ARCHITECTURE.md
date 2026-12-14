# SCMS architecture

Live: https://scms.bhusanshrestha.com.np

## Tiers

```
Browser
  │ HTTPS
Presentation   Next.js 16, React 19, Tailwind 4, TanStack Query, React Hook Form + Zod   (Vercel)
  │ /api rewrite, REST/JSON, HttpOnly cookies
Application    Express 5 + TypeScript: middleware → routes → controllers → models/services (Render, Docker)
  │
Data           PostgreSQL (Neon)  MongoDB (Atlas)        Backblaze B2      Redis (Upstash)
               business records   chat, notifications,   images, report    rate-limit counts
                                  order events           files
External       Resend (email), Google sign-in (optional)
```

Locally, Docker Compose runs the same tiers with MinIO instead of B2 and Mailpit instead of Resend.

## Code layout

| Path | Contents |
|---|---|
| `backend/src/routes` | Endpoints and the permission each needs ([endpoints.md](./endpoints.md)) |
| `backend/src/controllers`, `models`, `services` | Request handling, SQL, shared business steps |
| `backend/migrations` | `001_schema.sql`, the whole database, applied at start-up |
| `frontend/src/app` | Pages (`(app)` is the signed-in area) |
| `frontend/src/features`, `components` | Feature and shared UI code |
| `packages/schemas` | Zod schemas used by both sides |

## Roles and permissions

The organization type is the role. `permissionsForOrgType` in `backend/src/utils/permissions.ts` removes what a type cannot do; the server checks the rest on every protected request.

| Operation | Manufacturer | Wholesaler | Retailer |
|---|---|---|---|
| Products, categories, batches, price tiers, review replies | Yes | Yes | No |
| Bills of materials and production | Yes | No | No |
| Inventory view and adjustment | Yes | Yes | Yes |
| Place, cancel and receive orders | Yes | Yes | Yes |
| Approve, reject and process orders; create and dispatch shipments | Yes | Yes | No |
| File claims and returns | Yes | Yes | Yes |
| Decide claims and returns | Yes | Yes | No |
| Reviews, dashboard, reports, chat, notifications, own account | Yes | Yes | Yes |

## Trade rules and orders

- Manufacturer sells to manufacturer or wholesaler. Wholesaler sells to wholesaler or retailer. The server rejects other pairs.
- Creating an order prices each line from the seller's catalog, adds VAT and reserves stock in one transaction. An idempotency key stops duplicates.
- Status flow: `Pending → Approved → Processing → Shipped → Received → Completed`.
  `Rejected` and `Cancelled` are possible before shipping and release the reserved stock. A cancelled order can be reopened.
- A short receipt is recorded as a discrepancy and the order stays `Shipped`.

## Security

Argon2id password hashes; 15-minute access token and 7-day refresh token in cookies; CSRF double-submit; Helmet headers; CORS allow-list; rate limits; account lock after five failed logins; parameterised SQL; organization checks in queries; image uploads checked by size, type and content; secrets only in environment variables.
