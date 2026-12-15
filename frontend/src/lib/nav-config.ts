import type { Route } from 'next';
import {
  BarChart,
  Boxes,
  Building2,
  Landmark,
  CircleUser,
  ClipboardList,
  Factory,
  Layers,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Package,
  Percent,
  Scale,
  Search,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
  Tags,
  Truck,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { OrgType, Permission, RoleKind, SessionUser } from '@scms/schemas';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  href: Route;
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
export const NAV: NavGroup[] = [
  {
    id: 'overview',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        href: '/dashboard',
        kinds: ALL_KINDS,
      },
      { id: 'chat', label: 'Chat', icon: MessageSquare, href: '/chat', kinds: ALL_KINDS },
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
        kinds: ALL_KINDS,
        orgTypes: ['manufacturer', 'wholesaler'],
        anyOf: ['product.view'],
      },
      {
        id: 'categories',
        label: 'Categories',
        icon: Tags,
        href: '/categories',
        kinds: ALL_KINDS,
        orgTypes: ['manufacturer', 'wholesaler'],
        anyOf: ['product.view'],
      },
      {
        id: 'batches',
        label: 'Batches',
        icon: Layers,
        href: '/batches',
        kinds: ALL_KINDS,
        orgTypes: ['manufacturer', 'wholesaler'],
        anyOf: ['product.view'],
      },
      {
        id: 'price-tiers',
        label: 'Price tiers',
        icon: Percent,
        href: '/price-tiers',
        kinds: ALL_KINDS,
        orgTypes: ['manufacturer', 'wholesaler'],
        anyOf: ['product.view'],
      },
      {
        id: 'inventory',
        label: 'Inventory',
        icon: Boxes,
        href: '/inventory',
        kinds: ALL_KINDS,
        anyOf: ['inventory.view'],
      },
      {
        id: 'production',
        label: 'Production',
        icon: Factory,
        href: '/production',
        kinds: ['manufacturer'],
        anyOf: ['production.view'],
      },
      {
        id: 'boms',
        label: 'Bills of Materials',
        icon: Package,
        href: '/boms',
        kinds: ['manufacturer'],
        anyOf: ['bom.manage'],
      },
      {
        id: 'orders',
        label: 'Orders',
        icon: ClipboardList,
        href: '/orders',
        kinds: ALL_KINDS,
        anyOf: ['order.view'],
      },
      {
        id: 'credit',
        label: 'Credit',
        icon: Landmark,
        href: '/credit',
        kinds: ALL_KINDS,
        anyOf: ['order.view'],
      },
      {
        id: 'marketplace',
        label: 'Marketplace',
        icon: Store,
        href: '/marketplace',
        kinds: ALL_KINDS,
        anyOf: ['order.view', 'order.create'],
      },
      {
        id: 'listings',
        label: 'My listings',
        icon: Tags,
        href: '/listings',
        kinds: ALL_KINDS,
        orgTypes: ['manufacturer', 'wholesaler'],
        anyOf: ['product.update'],
      },
      {
        id: 'cart',
        label: 'Cart',
        icon: ShoppingCart,
        href: '/cart',
        kinds: ALL_KINDS,
        anyOf: ['order.create'],
      },
      {
        id: 'shipments',
        label: 'Shipments',
        icon: Truck,
        href: '/shipments',
        kinds: ALL_KINDS,
        anyOf: ['shipment.view'],
      },
      {
        id: 'returns',
        label: 'Returns',
        icon: Undo2,
        href: '/returns',
        kinds: ALL_KINDS,
        anyOf: ['return.view'],
      },
      {
        id: 'claims',
        label: 'Claims',
        icon: ClipboardList,
        href: '/claims',
        kinds: ALL_KINDS,
        anyOf: ['return.view', 'return.request', 'return.decide'],
      },
      {
        id: 'reviews',
        label: 'Reviews',
        icon: Star,
        href: '/reviews',
        kinds: ALL_KINDS,
        anyOf: ['product.view'],
      },
      {
        id: 'tracking',
        label: 'Tracking',
        icon: Search,
        href: '/tracking',
        kinds: ALL_KINDS,
        anyOf: ['order.view'],
      },
      {
        id: 'reports',
        label: 'Reports',
        icon: BarChart,
        href: '/reports',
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
        id: 'addresses',
        label: 'Addresses',
        icon: MapPin,
        href: '/addresses',
        kinds: ALL_KINDS,
        anyOf: ['address.manage'],
      },
      {
        id: 'organization',
        label: 'Organizations',
        icon: Building2,
        href: '/organizations',
        kinds: ALL_KINDS,
        anyOf: ['org.view'],
      },
    ],
  },
  {
    id: 'account',
    items: [
      { id: 'account', label: 'Account', icon: CircleUser, href: '/account', kinds: ALL_KINDS },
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