'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { ArrowLeft, Truck } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useOrderOptions } from '@/features/reference/use-options';
import { useUser } from '@/providers/auth';
import { useLiveRefresh } from '@/providers/live';

const shipmentSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  carrier: z.string().nullable().optional(),
  trackingNumber: z.string().nullable().optional(),
  status: z.string(),
  deliveryAddress: z.string().nullable().optional(),
  expectedDate: z.string().nullable().optional(),
  shipmentNote: z.string().nullable().optional(),
  returnReason: z.string().nullable().optional(),
  assignedAt: z.string().nullable().optional(),
  dispatchedAt: z.string().nullable().optional(),
  deliveredAt: z.string().nullable().optional(),
  createdAt: z.string(),
});

type Shipment = z.infer<typeof shipmentSchema>;

const STATUS_STEPS: { id: string; label: string }[] = [
  { id: 'pending', label: 'Pending' },
  { id: 'assigned', label: 'Assigned' },
  { id: 'dispatched', label: 'Dispatched' },
  { id: 'delivered', label: 'Delivered' },
];

const STATUS_BADGE: Record<string, string> = {
  pending: 'neutral',
  assigned: 'info',
  dispatched: 'info',
  in_transit: 'info',
  delivered: 'ok',
  returned: 'danger',
};

export default function ShipmentDetailPage() {
  const params = useParams<{ shipmentId: string }>();
  const shipmentId = params.shipmentId;

  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [carrier, setCarrier] = useState('');
  const { byId: orderById, label: orderLabel } = useOrderOptions();
  const myOrganizationId = useUser().organization?.id;
  const [trackingNumber, setTrackingNumber] = useState('');

  const load = useCallback(async () => {
    setNotFound(null);
    try {
      const res = await api.get(`/shipments/${shipmentId}`, shipmentSchema);
      setShipment(res);
      setCarrier(res.carrier ?? '');
      setTrackingNumber(res.trackingNumber ?? '');
    } catch (err) {
      setNotFound(err instanceof Error ? err.message : 'Failed to load shipment');
    } finally {
      setLoading(false);
    }
  }, [shipmentId]);
  useLiveRefresh(load);

  useEffect(() => {
    void load();
  }, [load]);

  const transition = async (action: 'assign' | 'dispatch' | 'deliver' | 'return', body?: unknown) => {
    setWorking(true);
    setFailure(null);
    try {
      await api.post(`/shipments/${shipmentId}/${action}`, body ?? {});
      await load();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'transition_failed', title: `Failed to ${action} shipment` }));
    } finally {
      setWorking(false);
    }
  };

  if (loading) return <ListSkeleton label="Loading shipment..." />;
  if (notFound || !shipment) return <Alert tone="danger">{notFound ?? 'Shipment not found'}</Alert>;

  // A returned shipment has passed every step.
  const currentStepIndex = shipment.status === 'returned'
    ? STATUS_STEPS.length
    : Math.max(0, STATUS_STEPS.findIndex((s) => s.id === shipment.status));
  const statusLabel = STATUS_STEPS[currentStepIndex]?.label ?? 'Returned';

  // The seller ships, the buyer receives. If the order is not loaded, the server still enforces it.
  const order = orderById.get(shipment.orderId);
  const isSeller = !order || order.buyerOrganizationId !== myOrganizationId;
  const isBuyer = !order || order.buyerOrganizationId === myOrganizationId;
  const waitingFor =
    (['pending', 'assigned'].includes(shipment.status) && !isSeller && 'Waiting for the seller to ship.') ||
    (shipment.status === 'dispatched' && !isBuyer && 'Waiting for the buyer to confirm delivery.');

  return (
    <div>
      {failure && <Alert tone="danger">{failure.userMessage}</Alert>}
      <PageHeader
        title={`Shipment ${shipment.trackingNumber ?? ''}`.trim()}
        description={`${orderLabel(shipment.orderId)} · ${statusLabel}`}
        actions={
          <Link
            href="/shipments"
            className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink"
          >
            <ArrowLeft className="size-4" /> Back to shipments
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-4">
        <div className="lg:col-span-3">
          <div className="rounded-sm border border-rail p-6 bg-surface">
            <div className="flex flex-wrap gap-2 mb-6">
              {STATUS_STEPS.map((step) => (
                <div key={step.id} className="flex items-center gap-2">
                  <Badge
                    tone={
                      STATUS_STEPS.indexOf(step) < currentStepIndex
                        ? 'ok'
                        : STATUS_STEPS.indexOf(step) === currentStepIndex
                          ? 'info'
                          : 'neutral'
                    }
                  >
                    {step.label}
                  </Badge>
                </div>
              ))}
              {shipment.status === 'returned' && <Badge tone="danger">Returned</Badge>}
            </div>
            <dl className="grid gap-4 md:grid-cols-2">
              <dt className="text-ink-soft text-sm">Tracking Number</dt>
              <dd className="text-ink font-mono">{shipment.trackingNumber || '—'}</dd>
              <dt className="text-ink-soft text-sm">Carrier</dt>
              <dd className="text-ink">{shipment.carrier || '—'}</dd>
              <dt className="text-ink-soft text-sm">Status</dt>
              <dd className="text-ink font-medium">
                <Badge tone={(STATUS_BADGE as Record<string, never>)[shipment.status] ?? 'neutral'}>
                  {shipment.status}
                </Badge>
              </dd>
              <dt className="text-ink-soft text-sm">Order ID</dt>
              <dd className="text-ink">{orderLabel(shipment.orderId)}</dd>
              <dt className="text-ink-soft text-sm">Expected Date</dt>
              <dd className="text-ink">
                {shipment.expectedDate ? formatDateTime(shipment.expectedDate) : '—'}
              </dd>
              <dt className="text-ink-soft text-sm">Delivery Address</dt>
              <dd className="text-ink">{shipment.deliveryAddress || '—'}</dd>
              <dt className="text-ink-soft text-sm">Note</dt>
              <dd className="text-ink">{shipment.shipmentNote || '—'}</dd>
              {shipment.returnReason && (
                <>
                  <dt className="text-ink-soft text-sm">Return Reason</dt>
                  <dd className="text-ink">{shipment.returnReason}</dd>
                </>
              )}
              <dt className="text-ink-soft text-sm">Created</dt>
              <dd className="text-ink">{formatDateTime(shipment.createdAt)}</dd>
              <dt className="text-ink-soft text-sm">Assigned</dt>
              <dd className="text-ink">
                {shipment.assignedAt ? formatDateTime(shipment.assignedAt) : '—'}
              </dd>
              <dt className="text-ink-soft text-sm">Dispatched</dt>
              <dd className="text-ink">
                {shipment.dispatchedAt ? formatDateTime(shipment.dispatchedAt) : '—'}
              </dd>
              <dt className="text-ink-soft text-sm">Delivered</dt>
              <dd className="text-ink">
                {shipment.deliveredAt ? formatDateTime(shipment.deliveredAt) : '—'}
              </dd>
            </dl>
          </div>
        </div>

        <div className="lg:col-span-1">
          <div className="rounded-sm border border-rail p-6 bg-surface">
            <h3 className="text-sm font-semibold text-ink mb-4 flex items-center gap-2">
              <Truck className="size-4" /> Actions
            </h3>

            {waitingFor && <p className="text-sm text-ink-soft">{waitingFor}</p>}

            {isSeller && shipment.status === 'pending' && (
              <div className="space-y-3">
                <Input
                  type="text"
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                  placeholder="Carrier name"
                />
                <Button
                  className="w-full"
                  loading={working}
                  onClick={() => void transition('assign', { carrier })}
                  disabled={working || !carrier.trim()}
                >
                  Assign carrier
                </Button>
              </div>
            )}

            {isSeller && shipment.status === 'assigned' && (
              <div className="space-y-3">
                <Input
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="Tracking number"
                />
                <Button
                  className="w-full"
                  loading={working}
                  onClick={() => void transition('dispatch', { trackingNumber })}
                  disabled={working || !trackingNumber.trim()}
                >
                  Dispatch
                </Button>
              </div>
            )}

            {isBuyer && shipment.status === 'dispatched' && (
              <Button
                className="w-full"
                loading={working}
                onClick={() => void transition('deliver')}
                disabled={working}
              >
                Mark as delivered
              </Button>
            )}

            {isBuyer && shipment.status === 'delivered' && (
              <Button
                variant="secondary"
                className="w-full"
                loading={working}
                onClick={() => void transition('return', { reason: 'Return to sender' })}
                disabled={working}
              >
                Return to sender
              </Button>
            )}

            {(shipment.status === 'returned' || shipment.status === 'in_transit') && (
              <p className="text-sm text-ink-soft">No actions available for this status.</p>
            )}

            <Button variant="secondary" className="w-full mt-3" onClick={() => void load()}>
              Refresh
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}