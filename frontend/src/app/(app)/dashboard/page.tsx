'use client';

import { BarChart, Bell, CreditCard, Package, Truck, Undo2, User } from 'lucide-react';
import type { RoleKind } from '@scms/schemas';
import { useEffect, useState, type ReactNode } from 'react';
import { PageHeader } from '@/components/shell/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { useUser } from '@/providers/auth';
import { toast } from '@/components/ui/use-toast';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { Skeleton, SkeletonCard, SkeletonLine, SkeletonText } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { z } from 'zod';

const EMPTY: Record<RoleKind, { title: string; body: string }> = {
  platform_admin: {
    title: 'Platform figures appear here',
    body: 'Organizations by type and status, and order totals, show up once organizations register and trade.',
  },
  org_admin: {
    title: 'Your figures appear once there is activity',
    body: 'Sales, purchases, stock levels and top products fill in as orders and stock are recorded.',
  },
  member: {
    title: 'Your figures appear once there is activity',
    body: 'Sales, purchases, stock levels and top products fill in as orders and stock are recorded.',
  },
  customer: {
    title: 'Your orders appear here',
    body: 'Once you place an order you can follow it from the shop to your door.',
  },
};

const intro: Record<RoleKind, string> = {
  platform_admin:
    'You approve organizations, watch the whole platform and step in when someone is locked out.',
  org_admin: `You run your organization: add your team, decide what each person can do, and manage products, stock and orders.`,
  member: `You work inside your organization with the access your administrator gave you. Your account page lists it.`,
  customer: 'Browse products from retailers, place orders and follow your deliveries.',
};

const dashboardOrgSchema = z.object({
  ordersByStatus: z.record(z.string(), z.object({ count: z.number(), total_amount: z.string() })),
  stock: z.object({
    total_stock: z.number(),
    total_reserved: z.number(),
    total_available: z.number(),
  }),
  customers: z.object({ customer_count: z.number() }),
});

const dashboardPlatformSchema = z.object({
  organizations: z.array(
    z.object({ type: z.string(), status: z.string(), count: z.number() }),
  ),
  ordersByStatus: z.array(
    z.object({ status: z.string(), count: z.number(), total_amount: z.string() }),
  ),
  usersByKind: z.array(z.object({ kind: z.string(), count: z.number() })),
  products: z.object({ product_count: z.number() }),
});

const customerDashboardSchema = z.object({
  totalOrders: z.number(),
  totalSpent: z.string(),
  totalReceived: z.number(),
  totalReturned: z.number(),
  ordersByStatus: z.record(z.string(), z.object({ count: z.number(), total_amount: z.string() })),
  orders: z.array(
    z.object({
      id: z.string(),
      orderNumber: z.string(),
      status: z.string(),
      total: z.string(),
      createdAt: z.string(),
    }),
  ),
});

type OrgDashboard = z.infer<typeof dashboardOrgSchema>;
type PlatformDashboard = z.infer<typeof dashboardPlatformSchema>;
type CustomerDashboard = z.infer<typeof customerDashboardSchema>;

const STATUS_BADGE: Record<string, 'ok' | 'warn' | 'danger' | 'info' | 'signal' | 'neutral'> = {
  Pending: 'neutral',
  Approved: 'info',
  Rejected: 'danger',
  Cancelled: 'danger',
  Processing: 'info',
  Shipped: 'ok',
  Received: 'ok',
  Completed: 'ok',
};

function KpiCard({
  title,
  value,
  delta,
  icon: Icon,
  tone = 'signal',
}: {
  title: string;
  value: string | number;
  delta?: string;
  icon: ReactNode;
  tone?: 'signal' | 'ok' | 'warn' | 'danger' | 'info' | 'neutral';
}) {
  return (
    <Card className="flex flex-col gap-3">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base">{title}</CardTitle>
            {delta && <CardDescription>{delta}</CardDescription>}
          </div>
          <div className={`size-8 rounded-sm flex items-center justify-center bg-${tone}-soft text-${tone}`}>
            {Icon}
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="text-2xl font-display font-semibold">{value}</div>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const user = useUser();
  const firstName = user.name.split(' ')[0] ?? user.name;
  const empty = EMPTY[user.kind];
  const isPlatformAdmin = user.kind === 'platform_admin';
  const isCustomer = user.kind === 'customer';

  const [loading, setLoading] = useState(true);
  const [orgDashboard, setOrgDashboard] = useState<OrgDashboard | null>(null);
  const [platformDashboard, setPlatformDashboard] = useState<PlatformDashboard | null>(null);
  const [customerDashboard, setCustomerDashboard] = useState<CustomerDashboard | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setFailure(null);
    try {
      if (isPlatformAdmin) {
        const [plat, org] = await Promise.all([
          api.get('/dashboards/platform', dashboardPlatformSchema),
          api.get('/dashboards/organization', dashboardOrgSchema),
        ]);
        setPlatformDashboard(plat);
        setOrgDashboard(org);
      } else if (isCustomer) {
        const data = await api.get('/dashboards/customer', customerDashboardSchema);
        setCustomerDashboard(data);
      } else {
        const data = await api.get('/dashboards/organization', dashboardOrgSchema);
        setOrgDashboard(data);
      }
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'unknown', title: 'Unable to load dashboard' }));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, [user.kind, isPlatformAdmin, isCustomer]);

  const totalOrders = orgDashboard
    ? Object.values(orgDashboard.ordersByStatus).reduce<number>((sum, s) => sum + (s as { count: number }).count, 0)
    : 0;
  const totalRevenue = orgDashboard
    ? Object.values(orgDashboard.ordersByStatus)
        .reduce<number>((sum, s) => sum + Number((s as { total_amount: string }).total_amount || 0), 0)
        .toFixed(2)
    : '0.00';
  const totalStock = orgDashboard ? orgDashboard.stock.total_stock : 0;
  const totalReserved = orgDashboard ? orgDashboard.stock.total_reserved : 0;
  const totalCustomers = orgDashboard ? orgDashboard.customers.customer_count : 0;

  const kpiCards = loading ? (
    <>
      <SkeletonCard className="h-24" />
      <SkeletonCard className="h-24" />
      <SkeletonCard className="h-24" />
      <SkeletonCard className="h-24" />
    </>
  ) : isCustomer ? (
    <>
      <KpiCard
        title="Your Orders"
        value={customerDashboard?.totalOrders ?? 0}
        delta={customerDashboard?.totalOrders ?? 0 > 0 ? 'Orders you placed' : 'No orders yet'}
        icon={<Package />}
        tone="info"
      />
      <KpiCard
        title="Total Spent"
        value={`NPR ${customerDashboard?.totalSpent ?? '0.00'}`}
        delta={customerDashboard?.totalOrders ?? 0 > 0 ? 'Across all your orders' : 'Place your first order'}
        icon={<CreditCard />}
        tone={customerDashboard?.totalOrders ?? 0 > 0 ? 'ok' : 'warn'}
      />
      <KpiCard
        title="Products Received"
        value={customerDashboard?.totalReceived ?? 0}
        delta={customerDashboard?.totalReceived ?? 0 > 0 ? 'Items delivered to you' : 'No deliveries yet'}
        icon={<Truck />}
        tone={customerDashboard?.totalReceived ?? 0 > 0 ? 'ok' : 'warn'}
      />
      <KpiCard
        title="Products Returned"
        value={customerDashboard?.totalReturned ?? 0}
        delta={customerDashboard?.totalReturned ?? 0 > 0 ? 'Items you returned' : 'No returns yet'}
        icon={<Undo2 />}
        tone={customerDashboard?.totalReturned ?? 0 > 0 ? 'warn' : 'neutral'}
      />
    </>
  ) : (
    <>
      <KpiCard
        title="Organizations"
        value={platformDashboard?.organizations.length ?? 0}
        delta={isPlatformAdmin ? `${platformDashboard?.organizations.length ?? 0} registered` : 'Pending first registration'}
        icon={<User />}
        tone="signal"
      />
      <KpiCard
        title="Active Orders"
        value={totalOrders}
        delta={totalOrders > 0 ? 'Orders across all statuses' : 'No activity yet'}
        icon={<Package />}
        tone="info"
      />
      <KpiCard
        title="Stock Value"
        value={totalStock}
        delta={totalReserved > 0 ? `${totalReserved} reserved` : 'Pending catalog data'}
        icon={<CreditCard />}
        tone={totalStock > 0 ? 'ok' : 'warn'}
      />
      <KpiCard
        title="Customers"
        value={totalCustomers}
        delta={totalCustomers > 0 ? 'Registered customers' : 'Awaiting first customer'}
        icon={<Truck />}
        tone="info"
      />
    </>
  );

  const mainCard = loading ? (
    <div className="space-y-3 p-4">
      <SkeletonLine className="w-3/4" />
      <SkeletonLine className="w-full" />
      <SkeletonLine className="w-1/2" />
      <SkeletonLine className="w-full" />
    </div>
  ) : isCustomer ? (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle>Your Orders</CardTitle>
        <CardDescription>Orders you placed, from most recent to oldest.</CardDescription>
      </CardHeader>
      <CardContent className="pt-0 overflow-auto">
        {customerDashboard?.orders.length ? (
          <div className="rounded-sm border border-rail bg-surface shadow-sm">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order #</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                  <TableHead className="text-right">Total (NPR)</TableHead>
                  <TableHead className="text-right">Placed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customerDashboard.orders.map((o) => (
                  <TableRow key={o.id} className="transition-colors hover:bg-sunken/20">
                    <TableCell className="font-medium text-ink">{o.orderNumber}</TableCell>
                    <TableCell className="text-right text-ink-soft">
                      <Badge tone={STATUS_BADGE[o.status] ?? 'info'}>{o.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right text-ink-soft">{o.total}</TableCell>
                    <TableCell className="text-right text-ink-soft text-xs">{o.createdAt}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState icon={Package} title="No orders yet">
            Once you place an order you can follow it from the shop to your door.
          </EmptyState>
        )}
      </CardContent>
      <CardFooter>
        <Button variant="secondary" size="sm" asChild>
          <a href="/orders">View all orders</a>
        </Button>
      </CardFooter>
    </Card>
  ) : (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle>Orders by status</CardTitle>
        <CardDescription>{isPlatformAdmin ? 'Platform-wide order counts' : 'Your organization orders by status'}</CardDescription>
      </CardHeader>
      <CardContent className="pt-0 overflow-auto">
        {orgDashboard ? (
          <div className="rounded-sm border border-rail bg-surface shadow-sm">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Count</TableHead>
                  <TableHead className="text-right">Total (NPR)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Object.entries(orgDashboard?.ordersByStatus ?? {}).map(([status, info]) => (
                  <TableRow key={status} className="transition-colors hover:bg-sunken/20">
                    <TableCell className="font-medium text-ink">{status}</TableCell>
                    <TableCell className="text-right text-ink-soft">{(info as { count: number }).count}</TableCell>
                    <TableCell className="text-right text-ink-soft">{(info as { total_amount: string }).total_amount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <EmptyState icon={Package} title="No orders yet">
            Orders will appear here once your organization creates them.
          </EmptyState>
        )}
      </CardContent>
      <CardFooter>
        <Button variant="secondary" size="sm" asChild>
          <a href="/orders">View all orders</a>
        </Button>
      </CardFooter>
    </Card>
  );

  const sideCard = isPlatformAdmin && platformDashboard ? (
    <Card className="flex flex-col">
      <CardHeader className="pb-3">
        <CardTitle>Platform overview</CardTitle>
        <CardDescription>Organizations, users, and products across the platform.</CardDescription>
      </CardHeader>
      <CardContent className="pt-0 overflow-auto">
        <div className="rounded-sm border border-rail bg-surface shadow-sm p-4">
          <dl className="grid gap-4 md:grid-cols-2">
            <dt className="text-ink-soft text-sm">Organizations</dt>
            <dd className="text-ink font-medium">{platformDashboard.organizations.reduce((sum, o) => sum + o.count, 0)}</dd>
            <dt className="text-ink-soft text-sm">Users</dt>
            <dd className="text-ink font-medium">{platformDashboard.usersByKind.reduce((sum, u) => sum + u.count, 0)}</dd>
            <dt className="text-ink-soft text-sm">Products</dt>
            <dd className="text-ink font-medium">{platformDashboard.products.product_count}</dd>
            <dt className="text-ink-soft text-sm">Platform orders</dt>
            <dd className="text-ink font-medium">
              {platformDashboard.ordersByStatus.reduce((sum, o) => sum + o.count, 0)}
            </dd>
          </dl>
        </div>
      </CardContent>
    </Card>
  ) : null;

  return (
    <>
      <PageHeader
        title={`Welcome, ${firstName}`}
        description={intro[user.kind]}
        actions={
          <Button variant="ghost" size="sm" onClick={() => toast({ title: 'Notifications', description: 'No new alerts.' })}>
            <Bell className="size-4" aria-label="Notifications" />
          </Button>
        }
      />

      {failure && <div className="mb-6"><Alert tone="danger">{failure.userMessage}</Alert></div>}

      <div className="grid gap-4 md:grid-cols-4">{kpiCards}</div>

      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        {mainCard}
        {sideCard}
      </div>
    </>
  );
}
