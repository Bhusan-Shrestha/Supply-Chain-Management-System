import type { Route } from 'next';
import {
  BarChart,
  Boxes,
  Building2,
  CircleUser,
  ClipboardList,
  Factory,
  FileClock,
  LayoutDashboard,
  Package,
  ShieldCheck,
  Truck,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { OrgType, Permission, RoleKind, SessionUser } from '@scms/schemas';

/**
 * ready  the screen exists and the item is a link
 * soon   the screen is not built yet: shown so people can see where things will live, never clickable
 *
 * When a screen ships, give its item an href and flip the status. Nothing else changes.
 */
export type NavStatus = 'ready' | 'soon';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  href: Route | null;
  status: NavStatus;
  /** Shown when the user holds at least one of these permissions. */
  anyOf?: readonly Permission[];
  kinds?: readonly RoleKind[];
  orgTypes?: readonly OrgType[];
}

export interface NavGroup {
  id: string;
  label?: string;
  items: NavItem[];
}

const ALL_KINDS: readonly RoleKind[] = ['manufacturer', 'wholesaler', 'retailer'];
const soon = (item: Omit<NavItem, 'href' | 'status'>): NavItem => ({
  ...item,
  href: null,
  status: 'soon',
});

export const NAV: NavGroup[] = [
  {
    id: 'overview',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        href: '/dashboard',
        status: 'ready',
        kinds: ALL_KINDS,
      },
    ],
  },
  {
    id: 'trade',
    label: 'Trade',
    items: [
      {
        id: 'products',
        label: 'Products',
        icon: Package,
        href: '/products',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['product.view'],
      },
      {
        id: 'inventory',
        label: 'Inventory',
        icon: Boxes,
        href: '/inventory',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['inventory.view'],
      },
      {
        id: 'production',
        label: 'Production',
        icon: Factory,
        href: '/production',
        status: 'ready',
        kinds: ['manufacturer'],
        anyOf: ['production.view'],
      },
      {
        id: 'boms',
        label: 'Bills of Materials',
        icon: Package,
        href: '/boms',
        status: 'ready',
        kinds: ['manufacturer'],
        anyOf: ['bom.manage'],
      },
      {
        id: 'orders',
        label: 'Orders',
        icon: ClipboardList,
        href: '/orders',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['order.view'],
      },
      {
        id: 'shipments',
        label: 'Shipments',
        icon: Truck,
        href: '/shipments',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['shipment.view'],
      },
      {
        id: 'returns',
        label: 'Returns',
        icon: Undo2,
        href: '/returns',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['return.view'],
      },
      {
        id: 'claims',
        label: 'Claims',
        icon: ClipboardList,
        href: '/claims',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['return.view', 'return.request', 'return.decide'],
      },
      {
        id: 'reports',
        label: 'Reports',
        icon: BarChart,
        href: '/reports',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['report.view', 'dashboard.view'],
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      {
        id: 'approvals',
        label: 'Approvals',
        icon: ShieldCheck,
        href: '/approvals',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['approval.manage_rules', 'approval.decide'],
      },
      {
        id: 'audit',
        label: 'Audit log',
        icon: FileClock,
        href: '/audit',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['audit.view'],
      },
      {
        id: 'organization',
        label: 'Organizations',
        icon: Building2,
        href: '/organizations',
        status: 'ready',
        kinds: ALL_KINDS,
        anyOf: ['org.view'],
      },
    ],
  },
  {
    id: 'account',
    items: [
      { id: 'account', label: 'Account', icon: CircleUser, href: '/account', status: 'ready', kinds: ALL_KINDS },
    ],
  },
];

/** The navigation this person should see. Hiding is a courtesy: every service checks again. */
export function visibleNav(user: SessionUser): NavGroup[] {
  const held = new Set<Permission>(user.permissions);
  const show = (item: NavItem): boolean =>
    (!item.kinds || item.kinds.includes(user.kind)) &&
    (!item.orgTypes ||
      (user.organization !== null && item.orgTypes.includes(user.organization.type))) &&
    (!item.anyOf || item.anyOf.some((p) => held.has(p)));

  return NAV.map((group) => ({ ...group, items: group.items.filter(show) })).filter(
    (g) => g.items.length > 0,
  );
}