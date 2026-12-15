'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CalendarClock,
  ClipboardList,
  Package,
  Plus,
  RefreshCw,
  ShoppingCart,
  Store,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonCard, SkeletonLine } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { formatDateOnly, formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useUser } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

const dashboardOrgSchema = z.object({
  ordersByStatus: z.record(
    z.string(),
    z.object({ count: z.number(), totalAmount: z.string() }),
  ),
  stock: z.object({
    totalStock: z.number(),
    totalReserved: z.number(),
    totalAvailable: z.number(),
    stockValue: z.string(),
    lowStock: z.number(),
    outOfStock: z.number(),
  }),
  counts: z.object({
    productCount: z.number(),
    batchCount: z.number(),
    ordersThisMonth: z.number(),
    activeOrders: z.number(),
    cancelledOrders: z.number(),
    totalOrders: z.number(),
    completedOrders: z.number(),
    activeOrderCount: z.number(),
  }),
  revenue: z.object({
    totalOrderValue: z.string(),
    currentMonth: z.string(),
    lastMonth: z.string(),
    growthPercent: z.number().nullable(),
  }),
  topProducts: z.array(
    z.object({
      productId: z.string(),
      name: z.string(),
      sku: z.string(),
      quantity: z.number(),
      revenue: z.string(),
    }),
  ),
  recentOrders: z.array(
    z.object({
      id: z.string(),
      orderNumber: z.string(),
      status: z.string(),
      total: z.string(),
      createdAt: z.string(),
      sellerName: z.string().nullable().optional(),
      buyerName: z.string().nullable().optional(),
    }),
  ),
  expiringBatches: z.array(
    z.object({
      productId: z.string(),
      id: z.string(),
      batchNumber: z.string(),
      expiryDate: z.string(),
      currentQuantity: z.number(),
      productName: z.string(),
    }),
  ),
  dailyOrders: z.array(
    z.object({ day: z.string(), count: z.number(), total: z.string() }),
  ),
});

type Dashboard = z.infer<typeof dashboardOrgSchema>;

type Tone = 'signal' | 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE_CLASS: Record<Tone, string> = {
  signal: 'bg-signal-soft text-signal',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  neutral: 'bg-sunken text-ink-soft',
};

const STATUS_BADGE: Record<string, Tone> = {
  Pending: 'neutral',
  Approved: 'info',
  Rejected: 'danger',
  Cancelled: 'danger',
  Processing: 'info',
  Shipped: 'info',
  Received: 'ok',
  Completed: 'ok',
};

function KpiCard({
  title,
  value,
  delta,
  icon,
  tone = 'signal',
}: {
  title: string;
  value: string | number;
  delta: ReactNode;
  icon: ReactNode;
  tone?: Tone;
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-2">
      <CardHeader className="pb-0">
        <div className="flex items-center justify-between gap-2">
          <CardDescription className="min-w-0 truncate text-xs font-medium uppercase tracking-wider text-ink-soft">
            {title}
          </CardDescription>
          <div className={`flex size-8 shrink-0 items-center justify-center rounded-sm ${TONE_CLASS[tone]}`}>
            {icon}
          </div>
        </div>
        {/* Own row, so the figure can never run under the icon; it shrinks on narrow cards. */}
        <div className="mt-2 whitespace-nowrap font-display text-[clamp(1.3rem,1.9vw,1.85rem)] font-semibold leading-tight text-ink">
          {value}
        </div>
      </CardHeader>
      <CardContent className="pt-0 text-xs text-ink-soft">{delta}</CardContent>
    </Card>
  );
}

function CardLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-sm font-medium text-signal underline-offset-4 hover:underline"
    >
      {children}
      <ArrowRight className="size-3.5" aria-hidden />
    </Link>
  );
}

export default function DashboardPage() {
  const user = useUser();
  const firstName = user.name.split(' ')[0] ?? user.name;
  // Retailers sell to no organization, so their order totals are purchases.
  const sells = user.organization?.type !== 'retailer';

  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const loadDashboard = useCallback(async () => {
    setFailure(null);
    try {
      const data = await api.get('/dashboards/organization', dashboardOrgSchema);
      setDashboard(data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'unknown', title: 'Unable to load dashboard' }));
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(loadDashboard);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const growth = dashboard?.revenue.growthPercent;
  const growthText =
    growth === null || growth === undefined
      ? 'Nothing last month to compare'
      : `${growth >= 0 ? '+' : ''}${growth}% vs last month`;
  const growthTone: Tone = growth === null || growth === undefined ? 'neutral' : growth >= 0 ? 'ok' : 'danger';
  const maxDaily = Math.max(1, ...(dashboard?.dailyOrders.map((day) => day.count) ?? [0]));

  return (
    <>
      <PageHeader
        title={`Welcome, ${firstName}`}
        description="A live view of orders and stock for your organization."
        actions={
          <div className="flex flex-wrap gap-2">
            {sells && (
            <Button variant="secondary" size="sm" asChild>
              <Link href="/products">
                <Plus className="size-4" /> Add product
              </Link>
            </Button>
            )}
            <Button size="sm" asChild>
              <Link href="/orders">
                <ShoppingCart className="size-4" /> New order
              </Link>
            </Button>
            <Button
              variant="secondary"
              onClick={() => void loadDashboard()}
              disabled={loading}
              aria-label="Refresh dashboard numbers"
              title="Refresh the numbers on this page"
            >
              <RefreshCw className={`size-4 ${loading ? 'motion-safe:animate-spin' : ''}`} aria-hidden />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </div>
        }
      />

      {failure && <div className="mb-6"><Alert tone="danger">{failure.userMessage}</Alert></div>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading || !dashboard ? (
          <>
            <SkeletonCard className="h-32" />
            <SkeletonCard className="h-32" />
            <SkeletonCard className="h-32" />
            <SkeletonCard className="h-32" />
          </>
        ) : (
          <>
            <KpiCard
              title={sells ? 'Monthly revenue' : 'Monthly purchases'}
              value={formatNpr(dashboard.revenue.currentMonth)}
              delta={
                <span className="inline-flex items-center gap-1">
                  {growth === null || growth === undefined ? null : growth >= 0 ? (
                    <TrendingUp className="size-3.5 text-ok" aria-hidden />
                  ) : (
                    <TrendingDown className="size-3.5 text-danger" aria-hidden />
                  )}
                  {growthText}
                </span>
              }
              icon={<Wallet className="size-4" aria-hidden />}
              tone={growthTone}
            />
            <KpiCard
              title="Active orders"
              value={dashboard.counts.activeOrderCount}
              delta={`${dashboard.counts.ordersThisMonth} created this month · ${dashboard.counts.totalOrders} total`}
              icon={<ClipboardList className="size-4" aria-hidden />}
              tone="info"
            />
            <KpiCard
              title="Stock value"
              value={formatNpr(dashboard.stock.stockValue)}
              delta={`${dashboard.stock.totalAvailable.toLocaleString()} units available of ${dashboard.stock.totalStock.toLocaleString()} on hand`}
              icon={<Boxes className="size-4" aria-hidden />}
              tone={Number(dashboard.stock.stockValue) === 0 ? 'warn' : 'ok'}
            />
            <KpiCard
              title="Products"
              value={dashboard.counts.productCount}
              delta={`${dashboard.counts.batchCount} batches tracked`}
              icon={<Package className="size-4" aria-hidden />}
              tone="signal"
            />
          </>
        )}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-[3fr_2fr]">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>Orders, last 10 days</CardTitle>
                <CardDescription>Number of orders recorded each day</CardDescription>
              </div>
              <CardLink href="/orders">View orders</CardLink>
            </div>
          </CardHeader>
          <CardContent>
            {loading || !dashboard ? (
              <div className="space-y-3">
                <SkeletonLine className="w-full" />
                <SkeletonLine className="w-3/4" />
                <SkeletonLine className="w-1/2" />
              </div>
            ) : dashboard.dailyOrders.every((day) => day.count === 0) ? (
              <EmptyState icon={ClipboardList} title="No orders yet">
                Orders from the last 10 days will appear here.
              </EmptyState>
            ) : (
              <div className="flex h-48 items-end gap-1 sm:gap-4 border-b border-rail pb-1">
                {dashboard.dailyOrders.map((day) => (
                  <div key={day.day} className="flex min-w-0 flex-1 flex-col items-center gap-2">
                    <span className="text-xs font-medium text-ink">{day.count}</span>
                    <div className="flex h-32 w-full items-end">
                      <div
                        className="mx-auto w-full max-w-14 rounded-t-sm bg-signal"
                        style={{ height: day.count ? `${Math.max(6, (day.count / maxDaily) * 100)}%` : 0 }}
                        title={`${day.count} orders · ${formatNpr(day.total)}`}
                      />
                    </div>
                    <span className="h-8 text-center text-xs leading-4 text-ink-soft">{day.day}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>Stock health</CardTitle>
                <CardDescription>Units in your organization&apos;s stock pool</CardDescription>
              </div>
              <CardLink href="/inventory">Inventory</CardLink>
            </div>
          </CardHeader>
          <CardContent>
            {loading || !dashboard ? (
              <div className="space-y-3">
                <SkeletonLine className="w-full" />
                <SkeletonLine className="w-3/4" />
                <SkeletonLine className="w-1/2" />
              </div>
            ) : (
              <>
                <dl className="grid grid-cols-3 gap-3">
                  <div className="rounded-sm bg-sunken/60 p-3">
                    <dt className="text-xs text-ink-soft">On hand</dt>
                    <dd className="mt-1 font-display text-xl text-ink">
                      {dashboard.stock.totalStock.toLocaleString()}
                    </dd>
                  </div>
                  <div className="rounded-sm bg-sunken/60 p-3">
                    <dt className="text-xs text-ink-soft">Reserved</dt>
                    <dd className="mt-1 font-display text-xl text-ink-soft">
                      {dashboard.stock.totalReserved.toLocaleString()}
                    </dd>
                  </div>
                  <div className="rounded-sm bg-signal-soft p-3">
                    <dt className="text-xs text-ink-soft">Available</dt>
                    <dd className="mt-1 font-display text-xl text-signal">
                      {dashboard.stock.totalAvailable.toLocaleString()}
                    </dd>
                  </div>
                </dl>
                <div className="mt-4 flex flex-wrap gap-2">
                  {dashboard.stock.lowStock > 0 && (
                    <Badge tone="warn" dot>
                      {dashboard.stock.lowStock} low stock
                    </Badge>
                  )}
                  {dashboard.stock.outOfStock > 0 && (
                    <Badge tone="danger" dot>
                      {dashboard.stock.outOfStock} out of stock
                    </Badge>
                  )}
                  {dashboard.stock.lowStock === 0 && dashboard.stock.outOfStock === 0 && (
                    <Badge tone="ok" dot>
                      All stocked products are healthy
                    </Badge>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-[3fr_2fr]">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>Recent orders</CardTitle>
                <CardDescription>The latest orders across your organization</CardDescription>
              </div>
              <CardLink href="/orders">All orders</CardLink>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {loading || !dashboard ? (
              <div className="space-y-3">
                <SkeletonLine className="w-full" />
                <SkeletonLine className="w-3/4" />
                <SkeletonLine className="w-1/2" />
              </div>
            ) : dashboard.recentOrders.length === 0 ? (
              <EmptyState icon={ShoppingCart} title="No orders yet">
                Your latest orders will appear here.
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-rail text-xs font-semibold uppercase tracking-wider text-ink-soft">
                    <tr>
                      <th className="py-2 pr-3">Order ID</th>
                      <th className="py-2 pr-3">Parties</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3 text-right">Total</th>
                      <th className="py-2 text-right">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rail">
                    {dashboard.recentOrders.map((order) => (
                      <tr key={order.id} className="transition-colors hover:bg-sunken/20">
                        <td className="py-2.5 pr-3">
                          <Link href={`/orders/${order.id}`} className="font-mono text-xs font-semibold text-signal underline-offset-4 hover:underline">
                            {order.orderNumber}
                          </Link>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="text-ink">{order.sellerName ?? 'Unknown seller'}</div>
                          <div className="text-xs text-ink-soft">to {order.buyerName ?? 'unknown buyer'}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge tone={STATUS_BADGE[order.status] ?? 'neutral'}>{order.status}</Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-right text-ink">{formatNpr(order.total)}</td>
                        <td className="py-2.5 text-right text-xs text-ink-soft">
                          {formatDateTime(order.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {sells && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Top products</CardTitle>
            <CardDescription>Best sellers in the last 90 days</CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {loading || !dashboard ? (
              <div className="space-y-3">
                <SkeletonLine className="w-full" />
                <SkeletonLine className="w-3/4" />
                <SkeletonLine className="w-1/2" />
              </div>
            ) : dashboard.topProducts.length === 0 ? (
              <EmptyState icon={Package} title="No product sales yet">
                Top products appear after your first orders.
              </EmptyState>
            ) : (
              <ol className="space-y-3">
                {dashboard.topProducts.map((product, index) => (
                  <li key={product.sku} className="flex items-center gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-sunken text-xs font-semibold text-ink-soft">
                      {index + 1}
                    </span>
                    <ProductThumb productId={product.productId} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{product.name}</p>
                      <p className="font-mono text-xs text-ink-soft">{product.sku}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-ink">{formatNpr(product.revenue)}</p>
                      <p className="text-xs text-ink-soft">{product.quantity.toLocaleString()} sold</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Orders by status</CardTitle>
            <CardDescription>Where your orders stand right now</CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {loading || !dashboard ? (
              <SkeletonLine className="w-full" />
            ) : Object.keys(dashboard.ordersByStatus).length === 0 ? (
              <p className="text-sm text-ink-soft">No orders recorded.</p>
            ) : (
              <ul className="space-y-2">
                {Object.entries(dashboard.ordersByStatus).map(([status, info]) => (
                  <li key={status} className="flex items-center justify-between gap-3 text-sm">
                    <Badge tone={STATUS_BADGE[status] ?? 'neutral'}>{status}</Badge>
                    <span className="text-ink-soft">
                      {info.count} · <span className="text-ink">{formatNpr(info.totalAmount)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle>Expiring soon</CardTitle>
                <CardDescription>Batches expiring within 90 days</CardDescription>
              </div>
              <CalendarClock className="size-4 text-warn" aria-hidden />
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {loading || !dashboard ? (
              <SkeletonLine className="w-full" />
            ) : dashboard.expiringBatches.length === 0 ? (
              <p className="text-sm text-ink-soft">Nothing is expiring in the next 90 days.</p>
            ) : (
              <ul className="space-y-3">
                {dashboard.expiringBatches.map((batch) => (
                  <li key={batch.id} className="flex items-start justify-between gap-3">
                    <ProductThumb productId={batch.productId} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">{batch.productName}</p>
                      <p className="font-mono text-xs text-ink-soft">{batch.batchNumber}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-medium text-warn">{formatDateOnly(batch.expiryDate)}</p>
                      <p className="text-xs text-ink-soft">{batch.currentQuantity.toLocaleString()} units</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Quick actions</CardTitle>
            <CardDescription>Jump to the work you do most</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            <Button variant="secondary" className="w-full justify-start" asChild>
              <Link href="/orders">
                <ShoppingCart className="size-4" /> Create an order
              </Link>
            </Button>
            {sells && (
            <Button variant="secondary" className="w-full justify-start" asChild>
              <Link href="/products">
                <Package className="size-4" /> Add a product
              </Link>
            </Button>
            )}
            <Button variant="secondary" className="w-full justify-start" asChild>
              <Link href="/inventory">
                <Boxes className="size-4" /> Record stock movement
              </Link>
            </Button>
            <Button variant="secondary" className="w-full justify-start" asChild>
              <Link href="/organizations">
                <Store className="size-4" /> Edit organization
              </Link>
            </Button>
            <p className="pt-2 text-xs text-ink-soft">
              <AlertTriangle className="mr-1 inline size-3.5 text-warn" aria-hidden />
              {dashboard
                ? `${dashboard.counts.cancelledOrders} cancelled · ${dashboard.counts.completedOrders} completed orders`
                : 'Loading order totals…'}
            </p>
            <p className="text-xs text-ink-soft">
              <ArrowUpRight className="mr-1 inline size-3.5" aria-hidden />
              Total order value: {dashboard ? formatNpr(dashboard.revenue.totalOrderValue) : '—'}
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
