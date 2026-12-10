'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { z } from 'zod';
import { Warehouse as WarehouseIcon, Boxes, Truck, ClipboardList, X, ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Sheet, SheetBody, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import Link from 'next/link';

const warehouseSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  name: z.string(),
  code: z.string(),
  location: z.string().optional(),
  capacity: z.number().optional(),
  active: z.boolean(),
  createdAt: z.string(),
});

type Warehouse = z.infer<typeof warehouseSchema>;

const balancesSchema = z.array(
  z.object({
    productId: z.string(),
    warehouseId: z.string(),
    onHand: z.number(),
    reserved: z.number(),
    available: z.number(),
    updatedAt: z.string(),
  }),
);

export default function WarehouseDetailPage() {
  const params = useParams<{ warehouseId: string }>();
  const warehouseId = params.warehouseId;

  const [warehouse, setWarehouse] = useState<Warehouse | null>(null);
  const [balances, setBalances] = useState<Array<{
    productId: string;
    warehouseId: string;
    onHand: number;
    reserved: number;
    available: number;
    updatedAt: string;
  }>>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canView = useCan('warehouse.view');
  const canAdjust = useCan('stock.adjust');

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [whRes, balRes] = await Promise.all([
          api.get(`/warehouses/${warehouseId}`, warehouseSchema).catch(() => null),
          api.get(`/stock/balances`, balancesSchema).catch(() => []),
        ]);

        if (whRes) setWarehouse(whRes);

        // Filter balances for this warehouse
        const whBalances = Array.isArray(balRes) ? balRes.filter((b) => b.warehouseId === warehouseId) : [];
        setBalances(whBalances);
      } catch (err) {
        if (err instanceof ApiError) setErrorMsg(err.userMessage);
        else setErrorMsg('Failed to load warehouse');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [warehouseId]);

  if (loading) return <div className="py-12 text-center text-sm text-ink-soft">Loading warehouse...</div>;
  if (errorMsg || !warehouse) return <Alert tone="danger">{errorMsg || 'Failed to load warehouse'}</Alert>;

  const warehouseBalances = balances.filter((b) => b.warehouseId === warehouseId);
  const totalOnHand = warehouseBalances.reduce((acc, b) => acc + b.onHand, 0);
  const totalAvailable = warehouseBalances.reduce((acc, b) => acc + b.available, 0);
  const totalReserved = warehouseBalances.reduce((acc, b) => acc + b.reserved, 0);

  return (
    <div>
      <PageHeader
        title={`Warehouse ${warehouse.code}`}
        description={`Location: ${warehouse.location ?? 'Not specified'} · Capacity: ${warehouse.capacity ?? 'Uncapped'} units`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/inventory">
              <Button variant="secondary">← Back to Inventory</Button>
            </Link>
          </div>
        }
      />

      {canView ? (
        <div className="grid gap-6 lg:grid-cols-4">
          {/* KPI Cards */}
          <div className="col-span-1 lg:col-span-2">
            <div className="rounded-sm border border-rail p-6 bg-surface">
              <h3 className="text-sm font-semibold text-ink mb-4">Warehouse Details</h3>
              <dl className="grid gap-4 md:grid-cols-2">
                <dt className="text-ink-soft text-sm">Warehouse Code</dt>
                <dd className="text-ink font-mono font-medium">{warehouse.code}</dd>
                <dt className="text-ink-soft text-sm">Name</dt>
                <dd className="text-ink">{warehouse.name}</dd>
                <dt className="text-ink-soft text-sm">Location</dt>
                <dd className="text-ink">{warehouse.location ?? 'Not specified'}</dd>
                <dt className="text-ink-soft text-sm">Capacity</dt>
                <dd className="text-ink">
                  {warehouse.capacity ? `${warehouse.capacity.toLocaleString()} units` : 'Uncapped'}
                </dd>
                <dt className="text-ink-soft text-sm">Status</dt>
                <dd className="text-ink">
                  <Badge tone={warehouse.active ? 'ok' : 'neutral'}>
                    {warehouse.active ? 'Active' : 'Inactive'}
                  </Badge>
                </dd>
                <dt className="text-ink-soft text-sm">Organization ID</dt>
                <dd className="text-ink font-mono">{warehouse.organizationId}</dd>
                <dt className="text-ink-soft text-sm">Created</dt>
                <dd className="text-ink">{formatDateTime(warehouse.createdAt)}</dd>
              </dl>
            </div>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <div className="rounded-sm border border-rail p-6 bg-surface">
              <h3 className="text-sm font-semibold text-ink mb-4">Stock Summary</h3>
              <div className="grid gap-4">
                <div className="p-4 rounded-sm border border-rail bg-surface/50">
                  <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">On Hand</p>
                  <p className="mt-2 font-display text-3xl text-ink">{totalOnHand.toLocaleString()}</p>
                </div>
                <div className="p-4 rounded-sm border border-rail bg-surface/50">
                  <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">Available</p>
                  <p className="mt-2 font-display text-3xl text-signal">{totalAvailable.toLocaleString()}</p>
                </div>
                <div className="p-4 rounded-sm border border-rail bg-surface/50">
                  <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">Reserved</p>
                  <p className="mt-2 font-display text-3xl text-ink-soft">{totalReserved.toLocaleString()}</p>
                </div>
                <div className="p-4 rounded-sm border border-rail bg-surface/50">
                  <p className="text-xs font-medium uppercase tracking-wider text-ink-soft">Product Lines</p>
                  <p className="mt-2 font-display text-3xl text-ink">{warehouseBalances.length}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Stock Balances Table */}
          <div className="col-span-full">
            <div className="rounded-sm border border-rail p-6 bg-surface">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-ink">Stock Balances</h3>
                {canAdjust && (
                  <Button variant="secondary" size="sm" asChild>
                    <Link href="/inventory">Record Movement</Link>
                  </Button>
                )}
              </div>
              {warehouseBalances.length === 0 ? (
                <EmptyState icon={Boxes} title="No stock in this warehouse">
                  No products are currently stored in this warehouse.
                </EmptyState>
              ) : (
                <Sheet className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                        <tr>
                          <th className="px-5 py-3.5">Product ID</th>
                          <th className="px-5 py-3.5 text-right">On Hand</th>
                          <th className="px-5 py-3.5 text-right">Reserved</th>
                          <th className="px-5 py-3.5 text-right">Available</th>
                          <th className="px-5 py-3.5">Status</th>
                          <th className="px-5 py-3.5">Last Updated</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rail">
                        {warehouseBalances.map((b, idx) => (
                          <tr key={`${b.productId}-${idx}`} className="transition-colors hover:bg-sunken/20">
                            <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-medium text-ink">
                              {b.productId}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-right font-medium text-ink">
                              {b.onHand.toLocaleString()}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-right text-ink-soft">
                              {b.reserved.toLocaleString()}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-right font-semibold text-signal">
                              {b.available.toLocaleString()}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5">
                              {b.available > 0 ? (
                                <Badge tone="ok" dot>In Stock</Badge>
                              ) : (
                                <Badge tone="warn" dot>Zero Stock</Badge>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                              {formatDateTime(b.updatedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Sheet>
              )}
            </div>
          </div>
        </div>
      ) : (
        <Alert tone="danger">You do not have permission to view warehouse details.</Alert>
      )}
    </div>
  );
}
