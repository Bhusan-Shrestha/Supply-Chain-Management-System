'use client';

import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { ArrowLeft, Image, Plus, Trash2, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Toaster } from '@/components/ui/toaster';
import { useToast } from '@/components/ui/use-toast';
import { api } from '@/lib/api';
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { RequirePermission } from '@/features/auth/guards';

const searchResponseSchema = z.object({
  query: z.string(),
  orders: z.array(
    z.object({
      type: z.literal('order'),
      id: z.string(),
      number: z.string(),
      status: z.string(),
      orgId: z.string().nullable(),
      sellerOrgId: z.string(),
      buyerOrgId: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  batches: z.array(
    z.object({
      type: z.literal('batch'),
      id: z.string(),
      batchNumber: z.string(),
      productId: z.string(),
      orgId: z.string(),
      currentQuantity: z.number(),
      expiryDate: z.string().nullable(),
    }),
  ),
});

const orderTrackingSchema = z.object({
  orderNumber: z.string(),
  buyerId: z.string(),
  sellerId: z.string(),
  sellerType: z.string(),
  buyerType: z.string(),
  orderDate: z.string(),
  total: z.string(),
  paymentMethod: z.string(),
  status: z.string(),
  statusTrail: z.array(
    z.object({
      id: z.string(),
      orderId: z.string(),
      fromStatus: z.string().nullable(),
      toStatus: z.string(),
      actor: z.string(),
      actorId: z.string(),
      actorName: z.string(),
      reason: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  shipment: z.object({
    id: z.string(),
    orderId: z.string(),
    status: z.string(),
    trackingNumber: z.string().nullable(),
    carrier: z.string().nullable(),
    assignedAt: z.string().nullable(),
    dispatchedAt: z.string().nullable(),
    deliveredAt: z.string().nullable(),
    createdAt: z.string(),
  }).nullable(),
  items: z.array(
    z.object({
      id: z.string(),
      orderId: z.string(),
      productId: z.string(),
      sku: z.string(),
      name: z.string(),
      unit: z.string(),
      quantity: z.number(),
      unitPrice: z.string(),
      lineSubtotal: z.string(),
      vatApplicable: z.boolean(),
      vatAmount: z.string(),
      lineTotal: z.string(),
      shippedQuantity: z.number().default(0),
      receivedQuantity: z.number().default(0),
      discrepancyQuantity: z.number().default(0),
      discrepancyReason: z.string().nullable(),
    }),
  ),
});

function TrackingPage() {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<{ type: string; id: string; number?: string; status?: string; orgId?: string | null; sellerOrgId?: string; buyerOrgId?: string | null; createdAt?: string }[]>([]);
  const [tracking, setTracking] = useState<any>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const { toast } = useToast();

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setFailure(null);
    try {
      const res = await api.get(`/tracking/search?q=${encodeURIComponent(query)}`, searchResponseSchema);
      setResults([...res.orders, ...res.batches]);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 500, code: 'unknown', title: 'Unknown error' }));
    } finally {
      setSearching(false);
    }
  };

  const viewOrderTracking = async (orderId: string, orderNumber: string) => {
    setTrackingLoading(true);
    setFailure(null);
    try {
      const res = await api.get(`/orders/${orderId}/tracking`, orderTrackingSchema);
      setTracking(res);
      toast({ title: `Order ${orderNumber}`, description: 'Tracking details loaded.' });
    } catch (err) {
      if (err instanceof ApiError) {
        setFailure(err);
        toast({ title: 'Tracking failed', description: err.userMessage, variant: 'destructive' });
      } else {
        toast({ title: 'Tracking failed', description: 'Unknown error', variant: 'destructive' });
      }
    } finally {
      setTrackingLoading(false);
    }
  };

  const STATUS_LABELS: Record<string, { label: string; tone: 'neutral' | 'info' | 'ok' | 'danger' | 'signal' }> = {
    Pending: { label: 'Pending', tone: 'neutral' },
    Approved: { label: 'Approved', tone: 'info' },
    Processing: { label: 'Processing', tone: 'info' },
    Shipped: { label: 'Shipped', tone: 'info' },
    Received: { label: 'Received', tone: 'ok' },
    Completed: { label: 'Completed', tone: 'ok' },
    Rejected: { label: 'Rejected', tone: 'danger' },
    Cancelled: { label: 'Cancelled', tone: 'danger' },
  };

  return (
    <div>
      <Toaster />
      <PageHeader
        title="Order Tracking"
        description="Track orders and product batches by order number or batch number."
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-8">
        <Card>
          <CardHeader>
            <CardTitle>Search Order or Batch</CardTitle>
            <CardTitle className="text-xs text-ink-soft">Enter an order number, batch number, or scanned QR code</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSearch} noValidate className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <Label>Order number, batch number, or QR code</Label>
                <Input
                  placeholder="e.g. ORD-ABC123 or BATCH-XYZ"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <Button type="submit" loading={searching}>
                {searching ? 'Searching...' : 'Search'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {results.length > 0 && (
        <div className="mb-8">
          <Card>
            <CardHeader>
              <CardTitle>Search Results ({results.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                    <tr>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Number</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Organization</th>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rail">
                    {results.map((item) => (
                      <tr key={item.id} className="hover:bg-sunken/20 cursor-pointer" onClick={() => {
                        if (item.type === 'order') {
                          void viewOrderTracking(item.id, item.number!);
                        }
                      }}>
                        <td className="px-4 py-3">
                          {item.type === 'order' ? (
                            <Badge tone="info">Order</Badge>
                          ) : (
                            <Badge tone="neutral">Batch</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-sm">
                          {(item as any).number ?? (item as any).batchNumber ?? '-'}
                        </td>
                        <td className="px-4 py-3">
                          {item.status ? (
                            <Badge
                              tone={STATUS_LABELS[item.status]?.tone ?? 'neutral'}
                            >
                              {STATUS_LABELS[item.status]?.label ?? item.status}
                            </Badge>
                          ) : (
                            <span className="text-ink-soft">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-soft">
                          {item.orgId ? item.orgId.slice(0, 8) + '...' : '-'}
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-soft">
                          {item.createdAt ? formatDateTime(item.createdAt) : '-'}
                        </td>
                        <td className="px-4 py-3">
                          <Button variant="secondary" size="sm" onClick={(e) => {
                            e.stopPropagation();
                            if (item.type === 'order') void viewOrderTracking(item.id, item.number!);
                          }}>
                            Track
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tracking && (
        <div className="mb-8">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Order Tracking: {tracking.orderNumber}</CardTitle>
              <Button variant="secondary" onClick={() => setTracking(null)}>
                <X className="mr-1.5 size-4" /> Close
              </Button>
            </CardHeader>
            <CardContent>
              <div className="grid gap-6 lg:grid-cols-4">
                {/* Order Info */}
                <div className="lg:col-span-2">
                  <div className="space-y-4">
                    <div className="bg-sunken rounded-sm p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-ink-soft">Order Number</span>
                        <span className="font-mono text-sm">{tracking.orderNumber}</span>
                      </div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-ink-soft">Buyer</span>
                        <span className="text-sm">{tracking.buyerType}</span>
                      </div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-ink-soft">Seller</span>
                        <span className="text-sm">{tracking.sellerType}</span>
                      </div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-ink-soft">Order Date</span>
                        <span className="text-sm">{formatDateTime(tracking.orderDate)}</span>
                      </div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-ink-soft">Total</span>
                        <span className="font-medium text-sm">{formatNpr(tracking.total)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-ink-soft">Payment</span>
                        <span className="text-sm">{tracking.paymentMethod}</span>
                      </div>
                    </div>

                    <p className="text-xs text-ink-soft font-medium mb-2">Current Status</p>
                    <Badge
                      tone={STATUS_LABELS[tracking.status]?.tone ?? 'neutral'}
                      className="text-sm"
                    >
                      {STATUS_LABELS[tracking.status]?.label ?? tracking.status}
                    </Badge>
                  </div>
                </div>

                {/* Shipment Info */}
                {tracking.shipment && (
                  <div className="lg:col-span-2">
                    <Card>
                      <CardHeader>
                        <CardTitle>Shipment</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <p className="text-xs text-ink-soft">Status</p>
                            <Badge>{tracking.shipment.status}</Badge>
                          </div>
                          <div>
                            <p className="text-xs text-ink-soft">Tracking Number</p>
                            <p className="text-sm font-mono">{tracking.shipment.trackingNumber ?? 'N/A'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-ink-soft">Carrier</p>
                            <p className="text-sm">{tracking.shipment.carrier ?? 'N/A'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-ink-soft">Dispatched</p>
                            <p className="text-sm">{tracking.shipment.dispatchedAt ? formatDateTime(tracking.shipment.dispatchedAt) : 'N/A'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-ink-soft">Delivered</p>
                            <p className="text-sm">{tracking.shipment.deliveredAt ? formatDateTime(tracking.shipment.deliveredAt) : 'N/A'}</p>
                          </div>
                          <div>
                            <p className="text-xs text-ink-soft">Expected</p>
                            <p className="text-sm">{tracking.shipment.expectedDate ? formatDateTime(tracking.shipment.expectedDate) : 'N/A'}</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {/* Status Trail */}
                <div className="lg:col-span-2">
                  <Card>
                    <CardHeader>
                      <CardTitle>Status Trail</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-4">
                        {tracking.statusTrail.map((entry: any) => (
                          <div key={entry.id} className="relative flex items-start gap-3 pl-4">
                            <div className="absolute left-0 top-1 w-2 h-2 rounded-full border-2 border-rail flex items-center justify-center">
                              <div className="w-1 h-1 rounded-full bg-ink" />
                            </div>
                            <div className="relative">
                              <span className="text-xs text-ink-soft block">
                                {entry.fromStatus ? entry.fromStatus : 'Order Created'} → {entry.toStatus}
                              </span>
                              <span className="text-xs text-ink font-mono">{entry.createdAt}</span>
                              <p className="text-xs text-ink-soft">{entry.reason ?? ''}</p>
                              <p className="text-xs text-ink-soft">{entry.actorName}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* Items */}
                <div className="lg:col-span-2">
                  <Card>
                    <CardHeader>
                      <CardTitle>Order Items</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-rail text-ink-soft">
                            <tr>
                              <th className="px-2 py-2">Product</th>
                              <th className="px-2 py-2 text-right">Qty</th>
                              <th className="px-2 py-2 text-right">Shipped</th>
                              <th className="px-2 py-2 text-right">Received</th>
                              <th className="px-2 py-2 text-right">Price</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-rail">
                            {tracking.items.map((item: any) => (
                              <tr key={item.id} className="hover:bg-sunken/20">
                                <td className="px-2 py-2">
                                  <div className="text-sm">{item.name}</div>
                                  <div className="text-xs text-ink-soft">{item.sku}</div>
                                </td>
                                <td className="px-2 py-2 text-right text-sm">{item.quantity}</td>
                                <td className="px-2 py-2 text-right text-sm">{item.shippedQuantity}</td>
                                <td className="px-2 py-2 text-right text-sm">
                                  {item.receivedQuantity}
                                  {item.discrepancyQuantity > 0 ? ` (-${item.discrepancyQuantity})` : ''}
                                </td>
                                <td className="px-2 py-2 text-right text-sm">{item.lineTotal}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function TrackingPageWrapper() {
  return (
    <RequirePermission anyOf={['order.view']}>
      <TrackingPage />
    </RequirePermission>
  );
}
