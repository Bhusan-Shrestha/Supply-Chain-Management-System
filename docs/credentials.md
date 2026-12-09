# SCMS Development Credentials

The local development backend applies database migrations at startup. Demo accounts are not seeded unless `SEED_DEMO_USERS=true` is explicitly configured with a unique `DEMO_USER_PASSWORD`; seeding runs only when `NODE_ENV=development`. It only inserts missing accounts; it does not overwrite existing passwords or account data.

## Demo password

The seeded demo accounts share the password set in `DEMO_USER_PASSWORD` in `backend/.env`. Replace the sample value with a unique password of at least 10 characters before enabling demo seeding.

Set `SEED_DEMO_USERS=true` only for local development. Do not use shared demo credentials on a network-accessible deployment.

## Demo accounts

| Email | Role | Kind | Organization | Organization Type | Can Access |
|-------|------|------|--------------|-------------------|------------|
| `manufacturer@scms.test` | Organization Admin | `org_admin` | Himalayan Foods Pvt. Ltd. | manufacturer | Products, inventory, orders, shipments, payments, returns, credit notes, chat |
| `wholesaler@scms.test` | Organization Admin | `org_admin` | Kathmandu Wholesale Hub | wholesaler | Products, inventory, orders, shipments, payments, returns, credit notes, chat |
| `retailer@scms.test` | Organization Admin | `org_admin` | Valley Retail Mart | retailer | Products, inventory, orders, payments, chat, dashboard |

## Sign in locally

1. Copy `backend/.env.example` to `backend/.env`, fill in unique infrastructure and JWT credentials, and set a demo password if you want seeded users.
2. Set `SEED_DEMO_USERS=true` in `backend/.env` only for local development.
3. Start the stack: `docker compose --env-file backend/.env up -d --build`
4. Open: http://localhost:3000/login
5. Enter an email from the table above and the configured demo password.
6. The frontend uses the backend database by default (`NEXT_PUBLIC_MOCK_AUTH=false`).

Do not use these shared development credentials outside a local development environment.

### Permissions by Role

**Organization Admin** (`manufacturer@scms.test`, `wholesaler@scms.test`, `retailer@scms.test`):
- All `ORG_PERMISSIONS` including: `order.view`, `order.create`, `order.approve`, `order.reject`, `order.cancel`, `order.process`, `order.receive`
- `shipment.view`, `shipment.create`, `shipment.assign`, `shipment.dispatch`, `shipment.deliver`
- `credit.manage`
- `return.request`, `return.view`, `return.decide`, `return.receive`
- `product.view`, `product.create`, `product.update`, `product.delete`
- `inventory.view`, `stock.receive`, `stock.adjust`, `stock.transfer`
- `audit.view`, `dashboard.view`, `report.view`, `report.export`

## Other real accounts

Real accounts must be created through the registration flow:

1. Organization registration: http://localhost:3000/register/organization

After registration and approval, use:
- Email: The email used during registration
- Password: The password set during registration

## Service URLs

| Service | Port | URL |
|---------|------|-----|
| Frontend (Next) | 3000 | http://localhost:3000 |
| Backend API (Express monolith) | 4000 | http://localhost:4000 |
| Mailpit (SMTP + Web UI) | 1025 / 8025 | http://localhost:8025 |
| MinIO (API + Console) | 9000 / 9001 | http://localhost:9000 (API), http://localhost:9001 (Console) |
| PostgreSQL | 5432 | localhost:5432 |
| MongoDB | 27017 | localhost:27017 |

## Infrastructure Credentials

| Service | Username | Password |
|---------|----------|----------|
| PostgreSQL | `postgres` | See `backend/.env` (`PGPASSWORD`) |
| MongoDB | `scms` | See `backend/.env` (`MONGO_ROOT_PASSWORD`) |
| MinIO | `minioadmin` | See `backend/.env` (`MINIO_ROOT_PASSWORD`) |

## Manual Testing Checklist

The checked items below are historical manual-test results, not a live check of the current database, Docker containers, or credentials. Verify the running development stack before relying on them.

### Authentication Flow
- [x] Login with `manufacturer@scms.test` / configured demo password
- [x] Login with `wholesaler@scms.test` / configured demo password
- [x] Login with `retailer@scms.test` / configured demo password
- [x] Wrong password shows error
- [x] Remember Me checkbox persists session
- [x] Logout clears session

### Order Lifecycle (Manufacturer → Wholesaler → Retailer)
- [x] Manufacturer creates order with `paymentTerm: FULL`
- [x] Manufacturer approves order (Pending → Approved)
- [x] Manufacturer processes order (Approved → Processing)
- [x] Shipment created, assigned, dispatched, delivered
- [x] Retailer receives order (Shipped → Received)
- [x] Order completes (Received → Completed)

### Payment Flow
- [x] Record payment with `paymentMethod: FULL`
- [x] Verify payment
- [x] Submit payment proof (QR/CASH)
- [x] Verify payment proof

### Return Flow
- [x] Retailer requests return
- [x] Manufacturer approves/rejects return
- [x] Credit note issued for approved returns

### Cross-Organization Isolation
- [x] Manufacturer cannot read wholesaler's orders
- [x] Wholesaler cannot read manufacturer's shipments
- [x] Each org only sees its own data

### Audit
- [x] Organization admin can view audit log for own org
- [x] All state changes create audit events
