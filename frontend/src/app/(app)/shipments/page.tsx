'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { ClipboardList, Plus, Search, Truck, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Sheet, SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const shipmentsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      orderId: z.string(),
      warehouseId: z.string(),
      shipmentNumber: z.string(),
      status: z.string(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const createShipmentSchema = z.object({
  orderId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  shipmentNumber: z.string().trim().min(1).max(50),
});

type Shipment = z.infer<typeof shipmentsResponseSchema>['data'][number];

type BadgeTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'signal';
const STATUS_BADGE: Record<string, BadgeTone> = {
  pending: 'neutral',
  dispatched: 'info',
  delivered: 'ok',
};

function ShipmentsContent() {
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canCreate = useCan('shipment.create');
  const canView = useCan('shipment.view');

  const loadShipments = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(
        `/shipments?limit=100${search ? `&search=${encodeURIComponent(search)}` : ''}`,
        shipmentsResponseSchema,
      );
      setShipments(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void loadShipments();
  }, [loadShipments]);

  const filtered = useMemo(() => {
    if (!search.trim()) return shipments;
    const q = search.toLowerCase();
    return shipments.filter(
      (s) => s.shipmentNumber.toLowerCase().includes(q) || s.orderId.toLowerCase().includes(q),
    );
  }, [shipments, search]);

  const onCreate = (values: z.infer<typeof createShipmentSchema>) => {
    setFormError(null);
    void api
      .post('/shipments', values)
      .then(() => {
        setModalOpen(false);
        return loadShipments();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to create shipment');
      });
  };

  const [workingId, setWorkingId] = useState<string | null>(null);
  const transition = async (id: string, action: 'dispatch' | 'deliver') => {
    setWorkingId(id);
    try {
      await api.post(`/shipments/${id}/${action}`, {});
      await loadShipments();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError(`Unable to ${action} shipment`);
    } finally {
      setWorkingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Shipments"
        description="Create shipments from orders and track them from dispatch to delivery."
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreate && (
              <Button onClick={() => setModalOpen(true)}>
                <Truck className="mr-1.5 size-4" /> New shipment
              </Button>
            )}
          </div>
        }
      />

      {failure && <Alert tone="danger" className="mb-6">{failure.userMessage}</Alert>}

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by shipment number or order ID..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> shipments
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading shipments...</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Truck}
          title={search ? 'No matching shipments' : 'No shipments yet'}
          action={
            canCreate && !search ? (
              <Button onClick={() => setModalOpen(true)}>Create your first shipment</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Shipments you create will appear here.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Shipment #</th>
                  <th className="px-5 py-3.5">Order ID</th>
                  <th className="px-5 py-3.5">Warehouse ID</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Created</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((s) => (
                  <tr key={s.id} className="transition-colors hover:bg-sunken/20">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-bold text-ink">
                      {s.shipmentNumber}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft">
                      {s.orderId}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-ink-soft">
                      {s.warehouseId}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={STATUS_BADGE[s.status] ?? 'neutral'}>{s.status}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {formatDateTime(s.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <div className="flex gap-2">
                        {s.status === 'pending' && (
                          <Button
                            size="sm"
                            loading={workingId === s.id}
                            onClick={() => void transition(s.id, 'dispatch')}
                            disabled={workingId !== null}
                          >
                            Dispatch
                          </Button>
                        )}
                        {s.status === 'dispatched' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={workingId === s.id}
                            onClick={() => void transition(s.id, 'deliver')}
                            disabled={workingId !== null}
                          >
                            Deliver
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Sheet>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Create shipment</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Link an order to a warehouse and give the shipment a number.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  onCreate({
                    orderId: fd.get('orderId') as string,
                    warehouseId: fd.get('warehouseId') as string,
                    shipmentNumber: fd.get('shipmentNumber') as string,
                  });
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Order ID">
                  {(c) => <Input {...c} placeholder="Order UUID" name="orderId" required />}
                </Field>
                <Field label="Warehouse ID">
                  {(c) => <Input {...c} placeholder="Warehouse UUID" name="warehouseId" required />}
                </Field>
                <Field label="Shipment number">
                  {(c) => (
                    <Input {...c} placeholder="e.g. SH-0102" name="shipmentNumber" required />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={workingId !== null}>
                    Create shipment
                  </Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ShipmentsPage() {
  return (
    <RequirePermission anyOf={['shipment.view', 'shipment.create']}>
      <ShipmentsContent />
    </RequirePermission>
  );
}
