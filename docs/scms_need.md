# SCMS — Project Needs & Trade Rules

## Summary of changes

This project now follows a simplified role model:

- **Platform administrator role removed.** There is no platform admin. No user can approve organizations, manage platform users, or see platform-wide metrics.
- **Customer role removed.** Customers can no longer register or place orders. Only organizations trade with other organizations.
- **One admin per organization.** Each organization has exactly one `org_admin` user (created during organization registration). That admin can do everything within their own organization.
- **Organization types:** `manufacturer`, `wholesaler`, `retailer`. The `customer` and `platform` organization types are removed.