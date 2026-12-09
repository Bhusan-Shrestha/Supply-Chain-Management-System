'use client';

import { useState } from 'react';
import { z } from 'zod';
import { Truck, ClipboardList, ArrowRight, CheckCircle2 } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';

const shipmentSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  orderId: z.string(),
  warehouseId: z.string(),
  shipmentNumber: z.string(),
  status: z.string(),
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
  delivered: 'ok',
};

export default async function ShipmentDetailPage({ params }: { params: Promise<{ shipmentId: string }> }) {
  const { shipmentId } = await params;

  let shipment: Shipment | null = null;
  let errorMsg: string | null = null;

  try {
    const res = await api.get(`/shipments/${shipmentId}`, shipmentSchema);
    shipment = res;
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : 'Failed to load shipment';
  }

  if (errorMsg || !shipment) return <Alert tone="danger">{errorMsg || 'Failed to load shipment'}</Alert>;

  const currentStepIndex = STATUS_STEPS.findIndex((s) => s.id === shipment.status);
  const currentStep: { id: string; label: string } = STATUS_STEPS[currentStepIndex >= 0 ? currentStepIndex : 0]!;

  const [workingId, setWorkingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const [assignTo, setAssignTo] = useState('');

  const transition = async (action: 'assign' | 'dispatch' | 'deliver' | 'return', body?: unknown) => {
    setWorkingId(shipmentId);
    setFailure(null);
    try {
      await api.post(`/shipments/${shipmentId}/${action}`, body);
      setAssignTo('');
      window.location.reload();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else setFailure(new ApiError({ status: 0, code: 'transition_failed', title: `Failed to ${action} shipment` }));
    } finally {
      setWorkingId(null);
    }
  };

  return (
    <div>
      {failure && <Alert tone="danger">{failure.userMessage}</Alert>}
      <PageHeader
        title={`Shipment ${shipment.shipmentNumber}`}
        description={`Order ${shipment.orderId} · ${currentStep.label}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {shipment.status === 'pending' && (
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={assignTo}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAssignTo(e.target.value)}
                  placeholder="Assign to user ID"
                  className="w-48"
                />
                <Button
                  loading={workingId === shipmentId}
                  onClick={() => void transition('assign', { assignedTo: assignTo })}
                  disabled={workingId !== null || !assignTo}
                >
                  Assign
                </Button>
                <Button
                  loading={workingId === shipmentId}
                  onClick={() => void transition('dispatch')}
                  disabled={workingId !== null}
                >
                  Dispatch
                </Button>
              </div>
            )}
            {shipment.status === 'dispatched' && (
              <Button
                loading={workingId === shipmentId}
                onClick={() => void transition('deliver')}
                disabled={workingId !== null}
              >
                Deliver
              </Button>
            )}
            {shipment.status === 'delivered' && (
              <Button
                variant="secondary"
                loading={workingId === shipmentId}
                onClick={() => void transition('return')}
                disabled={workingId !== null}
              >
                Return to Sender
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
              <dt className="text-ink-soft text-sm">Shipment Number</dt>
              <dd className="text-ink font-mono">{shipment.shipmentNumber}</dd>
              <dt className="text-ink-soft text-sm">Status</dt>
              <dd className="text-ink font-medium">
                <Badge tone={(STATUS_BADGE as any)[shipment.status] ?? 'neutral'}>{shipment.status}</Badge>
              </dd>
              <dt className="text-ink-soft text-sm">Order ID</dt>
              <dd className="text-ink">{shipment.orderId}</dd>
              <dt className="text-ink-soft text-sm">Warehouse ID</dt>
              <dd className="text-ink">{shipment.warehouseId}</dd>
              <dt className="text-ink-soft text-sm">Organization ID</dt>
              <dd className="text-ink">{shipment.organizationId}</dd>
              <dt className="text-ink-soft text-sm">Created</dt>
              <dd className="text-ink">{formatDateTime(shipment.createdAt)}</dd>
            </dl>
          </div>
        </div>
        <div className="col-span-1">
          <div className="rounded-sm border border-rail p-6 bg-surface">
            <h3 className="text-sm font-semibold text-ink mb-4">Actions</h3>
            {shipment.status === 'pending' && (
              <div className="space-y-2">
                <Input
                  type="text"
                  value={assignTo}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAssignTo(e.target.value)}
                  placeholder="Assign to user ID"
                />
                <Button
                  className="w-full mb-3"
                  loading={workingId === shipmentId}
                  onClick={() => void transition('assign', { assignedTo: assignTo })}
                  disabled={workingId !== null || !assignTo}
                >
                  Assign Shipment
                </Button>
                <Button
                  className="w-full mb-3"
                  loading={workingId === shipmentId}
                  onClick={() => void transition('dispatch')}
                  disabled={workingId !== null}
                >
                  Dispatch Shipment
                </Button>
              </div>
            )}
            {shipment.status === 'dispatched' && (
              <Button
                className="w-full mt-3"
                loading={workingId === shipmentId}
                onClick={() => void transition('deliver')}
                disabled={workingId !== null}
              >
                Mark as Delivered
              </Button>
            )}
            {shipment.status === 'delivered' && (
              <Button
                variant="secondary"
                className="w-full mt-3"
                loading={workingId === shipmentId}
                onClick={() => void transition('return')}
                disabled={workingId !== null}
              >
                Return to Sender
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}