# SCMS — Project Needs & Trade Rules

## Summary of changes

This project now follows a simplified role model:

- **Platform administrator role removed.** There is no platform admin. No user can approve organizations, manage platform users, or see platform-wide metrics.
- **Customer role removed.** Customers can no longer register or place orders. Only organizations trade with other organizations.
- **One admin per organization.** Each organization has exactly one `org_admin` user (created during organization registration). That admin can do everything within their own organization.
- **No user creation by org admin.** The org admin cannot create additional users. The org admin is the only user for the organization and has all permissions.
- **Organization types:** `manufacturer`, `wholesaler`, `retailer`. The `customer` and `platform` organization types are removed.

## What has been done

### Backend (completed)

- Remove `platform_admin` and `customer` from `ROLE_KINDS` / schemas
- Remove `platform_admin` from demo seeding (`bootstrap.ts`)
- Remove customer registration (`/auth/register/customer`)
- Remove `createCustomer` from `auth.model.ts`
- Simplify `user.controller.ts`: org_admin is the only user per org, no user creation by org admin
- Remove platform-only lock/unlock routes from `routes/users.ts`
- Remove `platform_admin` checks from all models and controllers
- Remove customer from trade rule buyer types (`tradeRule.controller.ts`)
- Remove platform dashboard, customer dashboard from `dashboard.controller.ts` and `dashboards.ts`
- Remove `platform_admin` from `group.controller.ts` scoping (groups feature removed)
- Update migrations: remove `customer` from org type CHECK, remove `customer` buyer type from trade_rules CHECK if needed

### Frontend (remaining)

- Remove `/register/customer` page and `CustomerRegisterForm`
- Remove customer registration choice from `register-choice.tsx`
- Remove `customer` from `RoleKind` / `ROLE_KINDS` in schemas
- Remove `customer` from nav config (`nav-config.ts`)
- Remove `customer` from labels (`labels.ts`)
- Remove customer references from `sidebar.tsx`, `dashboard/page.tsx`, `organizations/page.tsx`, `trade-rules/page.tsx`, `account/page.tsx`, `exports/page.tsx`, `reports/page.tsx`
- Remove platform-admin pages (`/platform-admin/*`, `/master-administrator/*`)
- Remove platform permission references from permissions schema

### Documentation

- `docs/scms_need.md` created (this file)
- `docs/update.md` deleted
- Updated `README.md`
- Updated `docs/scms-trade-rules.md`
- Updated `docs/endpoints.md`
- Updated `docs/credentials.md`
- Updated `docs/SCMS_TECHNOLOGY_ARCHITECTURE.md`

## Trade rules after changes

Allowed trades (organization-to-organization only):

| Seller | Buyer |
|--------|-------|
| Manufacturer | Manufacturer |
| Manufacturer | Wholesaler |
| Wholesaler | Wholesaler |
| Wholesaler | Retailer |

No trades to or from `customer`. No trades to or from `platform`.