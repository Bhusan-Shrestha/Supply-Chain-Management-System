import type { Route } from 'next';
import {
  Boxes,
  Building2,
  Bell,
  ClipboardList,
  Factory,
  FileClock,
  KeyRound,
  LayoutDashboard,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  Tags,
  Truck,
  Undo2,
  UserCog,
  Users,
  Warehouse,
  BarChart,
  CircleUser,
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

const ORG: readonly RoleKind[] = ['org_admin', 'member'];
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
        anyOf: ['dashboard.view'],
      },
    ],
  },
  {
    id: 'platform',
    label: 'Platform',
    items: [
      {
        id: 'organizations',
        label: 'Master administrator',
        icon: Building2,
        href: '/master-administrator',
        status: 'ready',
        kinds: ['platform_admin'],
        anyOf: ['platform.organization.view'],
      },
      {
        id: 'platform-users',
        label: 'Users',
        icon: Users,
        href: '/platform-admin/users',
        status: 'ready',
        kinds: ['platform_admin'],
        anyOf: ['platform.user.lock'],
      },
      {
        id: 'categories',
        label: 'Categories',
        icon: Tags,
        href: '/platform-admin/categories',
        status: 'ready',
        kinds: ['platform_admin'],
        anyOf: ['platform.category.manage'],
      },
      {
        id: 'moderation',
        label: 'Review moderation',
        icon: Star,
        href: '/platform-admin/moderation',
        status: 'ready',
        kinds: ['platform_admin'],
        anyOf: ['platform.review.moderate'],
      },
      {
        id: 'platform-audit',
        label: 'Audit log',
        icon: FileClock,
        href: '/platform-admin/audit',
        status: 'ready',
        kinds: ['platform_admin'],
        anyOf: ['platform.audit.view'],
      },
    ],
  },
  {
    id: 'marketplace',
    label: 'Shop',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        href: '/dashboard',
        status: 'ready',
        kinds: ['customer'],
        anyOf: ['dashboard.view'],
      },
      {
        id: 'notifications',
        label: 'Notifications',
        icon: Bell,
        href: '/notifications',
        status: 'ready',
        kinds: ['customer'],
        anyOf: ['notification.view'],
      },
      {
        id: 'browse',
        label: 'Browse products',
        icon: ShoppingBag,
        href: '/marketplace',
        status: 'ready',
        kinds: ['customer'],
        anyOf: ['cart.manage'],
      },
      {
        id: 'cart',
        label: 'Cart',
        icon: ShoppingCart,
        href: '/cart',
        status: 'ready',
        kinds: ['customer'],
        anyOf: ['cart.manage'],
      },
      {
        id: 'my-orders',
        label: 'My orders',
        icon: ClipboardList,
        href: '/orders',
        status: 'ready',
        kinds: ['customer'],
        anyOf: ['order.view'],
      },
      {
        id: 'my-returns',
        label: 'Returns',
        icon: Undo2,
        href: '/returns',
        status: 'ready',
        kinds: ['customer'],
        anyOf: ['return.view'],
      },
      {
        id: 'addresses',
        label: 'Saved addresses',
        icon: MapPin,
        href: '/addresses',
        status: 'ready',
        kinds: ['customer'],
        anyOf: ['address.manage'],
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
        kinds: ORG,
        anyOf: ['product.view'],
      },
      {
        id: 'inventory',
        label: 'Inventory',
        icon: Boxes,
        href: '/inventory',
        status: 'ready',
        kinds: ORG,
        anyOf: ['inventory.view'],
      },
      {
        id: 'warehouses',
        label: 'Warehouses',
        icon: Warehouse,
        href: '/inventory',
        status: 'ready',
        kinds: ORG,
        anyOf: ['warehouse.view'],
      },
      {
        id: 'production',
        label: 'Production',
        icon: Factory,
        href: '/production',
        status: 'ready',
        kinds: ORG,
        orgTypes: ['manufacturer'],
        anyOf: ['production.view'],
      },
      {
        id: 'boms',
        label: 'Bills of Materials',
        icon: Package,
        href: '/boms',
        status: 'ready',
        kinds: ORG,
        orgTypes: ['manufacturer'],
        anyOf: ['bom.manage'],
      },
      {
        id: 'orders',
        label: 'Orders',
        icon: ClipboardList,
        href: '/orders',
        status: 'ready',
        kinds: ORG,
        anyOf: ['order.view'],
      },
      {
        id: 'shipments',
        label: 'Shipments',
        icon: Truck,
        href: '/shipments',
        status: 'ready',
        kinds: ORG,
        anyOf: ['shipment.view'],
      },
      {
        id: 'returns',
        label: 'Returns',
        icon: Undo2,
        href: '/returns',
        status: 'ready',
        kinds: ORG,
        anyOf: ['return.view'],
      },
      {
        id: 'reports',
        label: 'Reports',
        icon: BarChart,
        href: '/reports',
        status: 'ready',
        kinds: ORG,
        anyOf: ['report.view', 'dashboard.view'],
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      {
        id: 'people',
        label: 'People',
        icon: UserCog,
        href: '/people',
        status: 'ready',
        kinds: ORG,
        anyOf: ['user.view'],
      },
      {
        id: 'groups',
        label: 'Groups and permissions',
        icon: KeyRound,
        href: '/groups',
        status: 'ready',
        kinds: ORG,
        anyOf: ['group.view'],
      },
      {
        id: 'approvals',
        label: 'Approvals',
        icon: ShieldCheck,
        href: '/approvals',
        status: 'ready',
        kinds: ORG,
        anyOf: ['approval.manage_rules', 'approval.decide'],
      },
      {
        id: 'audit',
        label: 'Audit log',
        icon: FileClock,
        href: '/audit',
        status: 'ready',
        kinds: ORG,
        anyOf: ['audit.view'],
      },
      {
        id: 'organization',
        label: 'Organization',
        icon: Building2,
        href: '/organizations',
        status: 'ready',
        kinds: ORG,
        anyOf: ['org.view'],
      },
    ],
  },
  {
    id: 'account',
    items: [
      { id: 'account', label: 'Account', icon: CircleUser, href: '/account', status: 'ready' },
      { id: 'settings', label: 'Settings', icon: KeyRound, href: '/settings', status: 'ready' },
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
