'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import { ClipboardList, ArrowRight, CheckCircle2, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { formatDateTime, formatNpr } from '@/lib/format';
import { useCan } from '@/providers/auth';
import { ApiError } from '@/lib/problem';

const orderSchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  organizationId: z.string(),
  sellerOrganizationId: z.string(),
  sellerOrganizationType: z.string(),
  buyerOrganizationId: z.string().nullable(),
  buyerOrganizationType: z.string().optional(),
  status: z.enum([
    'Pending',
    'Approved',
    'Processing',
    'Shipped',
    'Received',
    'Completed',
    'Rejected',
    'Cancelled',
  ]),
  paymentTerm: z.string(),
  paymentStatus: z.string(),
  subtotal: z.string(),
  vatAmount: z.string(),
  total: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

type Order = z.infer<typeof orderSchema>;

const STATUS_STEPS: { id: string; label: string }[] = [
  { id: 'Pending', label: 'Pending' },
  { id: 'Approved', label: 'Approved' },
  { id: 'Processing', label: 'Processing' },
  { id: 'Shipped', label: 'Shipped' },
  { id: 'Received', label: 'Received' },
  { id: 'Completed', label: 'Completed' },
];

const STATUS_BADGE: Record<string, string> = {
  Pending: 'neutral',
  Approved: 'info',
  Processing: 'info',
  Shipped: 'info',
  Received: 'ok',
  Completed: 'ok',
  Rejected: 'destructive',
  Cancelled: 'destructive',
};

export default function OrderDetailPage({ params }: { params: Promise<{ orderId: string }> }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const canView = useCan('order.view');
  const canApprove = useCan('order.approve');
  const canProcess = useCan('order.process');
  const canCancel = useCan('order.cancel');
  const canReceive = useCan('order.receive');
  const canComplete = useCan('order.process');
  const canReopen = useCan('order.cancel');
  const canClaim = useCan('order.view');

  const orderId = (params as unknown as { orderId: string }).orderId;

  const [workingId, setWorkingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const transition = async (action: 'approve' | 'reject' | 'cancel' | 'process' | 'receive' | 'complete' | 'reopen', body?: unknown) => {
    setWorkingId(orderId);
    setFailure(null);
    try {
      await api.post(`/orders/${orderId}/${action}`, body ?? {});
      const res = await api.get(`/orders/${orderId}`, orderSchema);
      setOrder(res);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setErrorMsg(err instanceof Error ? err.message : `Failed to ${action} order`);
    } finally {
      setWorkingId(null);
    }
  };

  useEffect(() => {
    async function load() {
      try {
        const res = await api.get(`/orders/${orderId}`, orderSchema);
        setOrder(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load order');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [orderId]);

  if (loading) return <div className="py-12 text-center text-sm text-ink-soft">Loading order...</div>;

  if (errorMsg || !order) return <Alert tone="danger">{errorMsg || 'Failed to load order'}</Alert>;

  if (failure) return <Alert tone="danger">{failure.userMessage}</Alert>;

  const currentStepIndex = STATUS_STEPS.findIndex((s) => s.id === order.status);
  const currentStep: { id: string; label: string } = STATUS_STEPS[currentStepIndex >= 0 ? currentStepIndex : 0]!;

  return (
    <div>
      <PageHeader
        title={`Order ${order.orderNumber}`}
        description={`Status: ${order.status} · ${formatNpr(order.total)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {order.status === 'Pending' && (
              <Button
                loading={workingId === orderId}
                onClick={() => void transition('approve')}
                disabled={workingId !== null}
              >
                Approve
              </Button>
            )}
            {order.status === 'Pending' && (
              <Button
                variant="secondary"
                loading={workingId === orderId}
                onClick={() => void transition('cancel')}
                disabled={workingId !== null}
              >
                Cancel
              </Button>
            )}
            {(order.status === 'Pending' || order.status === 'Approved' || order.status === 'Processing') && (
              <Button
                variant="outline"
                loading={workingId === orderId}
                onClick={() => void transition('reject')}
                disabled={workingId !== null}
              >
                Reject
              </Button>
            )}
            {order.status === 'Approved' && (
              <Button
                loading={workingId === orderId}
                onClick={() => void transition('process')}
                disabled={workingId !== null}
              >
                Process
              </Button>
            )}
            {order.status === 'Shipped' && (
              <Button
                loading={workingId === orderId}
                onClick={() => void transition('receive')}
                disabled={workingId !== null}
              >
                Receive
              </Button>
            )}
            {order.status === 'Received' && (
              <Button
                loading={workingId === orderId}
                onClick={() => void transition('complete')}
                disabled={workingId !== null}
              >
                Complete
              </Button>
            )}
            {order.status === 'Cancelled' && (
              <Button
                variant="secondary"
                loading={workingId === orderId}
                onClick={() => void transition('reopen')}
                disabled={workingId !== null}
              >
                Reopen
              </Button>
            )}
            {canClaim && (
              <Button
                variant="outline"
                onClick={() => (window.location.href = `/orders/${orderId}/claims`)}
              >
                File Claim
              </Button>
            )}
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Refresh
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-4">
        <div className="col-span-3">
          <div className="rounded-sm border border-rail p-6 bg-surface">
            <div className="flex flex-wrap gap-2 mb-6">
              {STATUS_STEPS.map((step) => (
                <div key={step.id} className="flex items-center gap-2">
                  <Badge
                    tone={
                      STATUS_STEPS.indexOf(step) < STATUS_STEPS.indexOf(currentStep)
                        ? 'ok'
                        : STATUS_STEPS.indexOf(step) === STATUS_STEPS.indexOf(currentStep)
                          ? 'info'
                          : 'neutral'
                    }
                  >
                    {step.label}
                  </Badge>
                </div>
              ))}
            </div>
            <dl className="grid gap-4 md:grid-cols-2">
              <dt className="text-ink-soft text-sm">Order Number</dt>
              <dd className="text-ink font-mono">{order.orderNumber}</dd>
              <dt className="text-ink-soft text-sm">Status</dt>
              <dd className="text-ink font-medium">
                <Badge tone={(STATUS_BADGE as any)[order.status] ?? 'neutral'}>{order.status}</Badge>
              </dd>
              <dt className="text-ink-soft text-sm">Payment Term</dt>
              <dd className="text-ink">{order.paymentTerm}</dd>
              <dt className="text-ink-soft text-sm">Payment Status</dt>
              <dd className="text-ink">{order.paymentStatus}</dd>
              <dt className="text-ink-soft text-sm">Seller Organization</dt>
              <dd className="text-ink">{order.sellerOrganizationType}</dd>
              <dt className="text-ink-soft text-sm">Buyer Organization</dt>
              <dd className="text-ink">{order.buyerOrganizationType ?? 'Customer'}</dd>
              <dt className="text-ink-soft text-sm">Subtotal</dt>
              <dd className="text-ink font-mono">{formatNpr(order.subtotal)}</dd>
              <dt className="text-ink-soft text-sm">VAT</dt>
              <dd className="text-ink font-mono">{formatNpr(order.vatAmount)}</dd>
              <dt className="text-ink-soft text-sm">Total</dt>
              <dd className="text-ink font-mono font-bold">{formatNpr(order.total)}</dd>
              <dt className="text-ink-soft text-sm">Created</dt>
              <dd className="text-ink">{formatDateTime(order.createdAt)}</dd>
              <dt className="text-ink-soft text-sm">Updated</dt>
              <dd className="text-ink">{formatDateTime(order.updatedAt)}</dd>
            </dl>
          </div>
        </div>
        <div className="col-span-1">
          <div className="rounded-sm border border-rail p-6 bg-surface">
            <h3 className="text-sm font-semibold text-ink mb-4">Actions</h3>
            {order.status === 'Pending' && (
              <Button
                className="w-full mb-3"
                loading={workingId === orderId}
                onClick={() => void transition('approve')}
                disabled={workingId !== null}
              >
                Approve Order
              </Button>
            )}
            {order.status === 'Pending' && (
              <Button
                variant="secondary"
                className="w-full mb-3"
                loading={workingId === orderId}
                onClick={() => void transition('cancel')}
                disabled={workingId !== null}
              >
                Cancel Order
              </Button>
            )}
            {(order.status === 'Pending' || order.status === 'Approved' || order.status === 'Processing') && (
              <Button
                variant="outline"
                className="w-full mb-3"
                loading={workingId === orderId}
                onClick={() => void transition('reject')}
                disabled={workingId !== null}
              >
                Reject Order
              </Button>
            )}
            {order.status === 'Approved' && (
              <Button
                className="w-full mb-3"
                loading={workingId === orderId}
                onClick={() => void transition('process')}
                disabled={workingId !== null}
              >
                Process Order
              </Button>
            )}
            {order.status === 'Shipped' && (
              <Button
                className="w-full mb-3"
                loading={workingId === orderId}
                onClick={() => void transition('receive')}
                disabled={workingId !== null}
              >
                Receive Order
              </Button>
            )}
            {order.status === 'Received' && (
              <Button
                className="w-full mb-3"
                loading={workingId === orderId}
                onClick={() => void transition('complete')}
                disabled={workingId !== null}
              >
                Complete Order
              </Button>
            )}
            {order.status === 'Cancelled' && (
              <Button
                variant="secondary"
                className="w-full mb-3"
                loading={workingId === orderId}
                onClick={() => void transition('reopen')}
                disabled={workingId !== null}
              >
                Reopen Order
              </Button>
            )}
            <Button variant="secondary" className="w-full" onClick={() => window.location.reload()}>
              Refresh Status
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}