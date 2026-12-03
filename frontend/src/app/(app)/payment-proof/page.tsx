'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { Receipt, Plus, Search, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const paymentProofsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      orderId: z.string(),
      orderNumber: z.string().nullable(),
      proofImage: z.string().nullable(),
      proofType: z.string().nullable(),
      verified: z.boolean(),
      verifyReason: z.string().nullable(),
      verifiedBy: z.string().nullable(),
      verifiedAt: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type PaymentProof = z.infer<typeof paymentProofsResponseSchema>['data'][number];

const submitProofSchema = z.object({
  orderId: z.string().uuid(),
  proofImage: z.string().min(1).max(255),
  proofType: z.enum(['QR', 'CASH', 'OTHER']),
});

type SubmitProofInput = z.input<typeof submitProofSchema>;

const verifyProofSchema = z.object({
  verified: z.string().refine((v) => v === 'true' || v === 'false', {
    message: 'Must be true or false',
  }).transform((v) => v === 'true'),
  reason: z.string().optional(),
});

type VerifyProofInput = z.input<typeof verifyProofSchema>;

const PROOF_TYPE_LABEL: Record<string, string> = {
  QR: 'QR Code',
  CASH: 'Cash',
  OTHER: 'Other',
};

function PaymentProofsContent() {
  const [proofs, setProofs] = useState<PaymentProof[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [verifyModal, setVerifyModal] = useState<PaymentProof | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const canUpload = useCan('payment.upload_proof');
  const canVerify = useCan('payment.confirm');

  const proofForm = useForm<SubmitProofInput>({
    resolver: zodResolver(submitProofSchema),
    defaultValues: { orderId: '', proofImage: '', proofType: 'QR' },
    mode: 'onTouched',
  });

  const verifyForm = useForm<VerifyProofInput>({
    resolver: zodResolver(verifyProofSchema),
    defaultValues: { verified: 'true', reason: '' },
    mode: 'onTouched',
  });

  const { register: pRegister, handleSubmit: pHandleSubmit, reset: pReset, formState: pFormState } = proofForm;
  const { isSubmitting: pIsSubmitting } = pFormState;
  const { register: vRegister, handleSubmit: vHandleSubmit, reset: vReset, formState: vFormState } = verifyForm;
  const { isSubmitting: vIsSubmitting } = vFormState;

  const loadProofs = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(
        `/payments/proofs?search=${encodeURIComponent(search)}`,
        paymentProofsResponseSchema,
      );
      setProofs(res.data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void loadProofs();
  }, [loadProofs]);

  const filtered = useMemo(() => {
    if (!search.trim()) return proofs;
    const q = search.toLowerCase();
    return proofs.filter(
      (p) => p.orderId.toLowerCase().includes(q) || (p.orderNumber ?? '').toLowerCase().includes(q),
    );
  }, [proofs, search]);

  const onSubmitProof = pHandleSubmit(async (values) => {
    setFormError(null);
    setSubmitting(true);
    try {
      await api.post(`/payments/${values.orderId}/proof`, {
        proofImage: values.proofImage,
        proofType: values.proofType,
      });
      pReset();
      setModalOpen(false);
      await loadProofs();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to submit payment proof');
    } finally {
      setSubmitting(false);
    }
  });

  const onVerifyProof = vHandleSubmit(async (values) => {
    if (!verifyModal) return;
    setFormError(null);
    try {
      await api.post(`/payments/${verifyModal.orderId}/proof/${verifyModal.id}/verify`, values);
      vReset();
      setVerifyModal(null);
      await loadProofs();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to verify payment proof');
    }
  });

  return (
    <div>
      <PageHeader
        title="Payment Proofs"
        description="Submit and verify payment proofs for your orders."
        actions={
          canUpload && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Submit proof
            </Button>
          )
        }
      />

      {failure && <Alert tone="danger">{failure.userMessage}</Alert>}

      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order ID..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          {filtered.filter((p) => !p.verified).length} pending verification · {filtered.length} total
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading payment proofs...</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Receipt} title="No payment proofs">
          Submit a payment proof for an order to get started.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((proof) => (
            <div key={proof.id} className="p-4">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">Order {proof.orderId.slice(0, 8)}</span>
                    {proof.orderNumber && (
                      <span className="text-xs text-ink-faint font-mono">#{proof.orderNumber}</span>
                    )}
                  </div>
                  <p className="text-sm text-ink-soft">
                    {PROOF_TYPE_LABEL[proof.proofType ?? 'OTHER']} · {formatDateTime(proof.createdAt)}
                  </p>
                </div>
                <div className="flex gap-2">
                  {proof.verified ? (
                    <Badge tone="ok" className="text-xs">
                      Verified
                    </Badge>
                  ) : (
                    <Badge tone="neutral" className="text-xs">
                      Pending
                    </Badge>
                  )}
                  {canVerify && !proof.verified && (
                    <Button size="sm" variant="secondary" onClick={() => setVerifyModal(proof)}>
                      Verify
                    </Button>
                  )}
                </div>
              </div>
              {proof.verifyReason && (
                <p className="text-xs text-ink-soft">Verifier note: {proof.verifyReason}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Submit Payment Proof</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Upload proof of payment for an order. A seller will verify it.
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
              <form onSubmit={onSubmitProof} noValidate className="space-y-4">
                <Field label="Order ID">
                  {(c) => (
                    <Input {...c} {...pRegister('orderId')} placeholder="Order UUID" required />
                  )}
                </Field>
                <Field label="Proof reference or image URL (255 characters max)">
                  {(c) => (
                    <Input
                      {...c}
                      {...pRegister('proofImage')}
                      placeholder="https://..."
                      required
                    />
                  )}
                </Field>
                <Field label="Proof Type">
                  {(c) => (
                    <select {...c} {...pRegister('proofType')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="QR">QR Code</option>
                      <option value="CASH">Cash</option>
                      <option value="OTHER">Other</option>
                    </select>
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={pIsSubmitting || submitting}>
                    Submit proof
                  </Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}

      {verifyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Verify Payment Proof</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">Approve or reject this payment proof.</p>
              </div>
              <button
                type="button"
                onClick={() => setVerifyModal(null)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onVerifyProof} noValidate className="space-y-4">
                <Field label="Decision">
                  {(c) => (
                    <select {...c} {...vRegister('verified')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="true">Approve</option>
                      <option value="false">Reject</option>
                    </select>
                  )}
                </Field>
                <Field label="Reason (optional)">
                  {(c) => (
                    <Input {...c} {...vRegister('reason')} placeholder="Reason for decision" />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setVerifyModal(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={vIsSubmitting}>
                    Confirm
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

export default function PaymentProofsPage() {
  return (
    <RequirePermission anyOf={['payment.upload_proof', 'payment.confirm', 'payment.view']}>
      <PaymentProofsContent />
    </RequirePermission>
  );
}
