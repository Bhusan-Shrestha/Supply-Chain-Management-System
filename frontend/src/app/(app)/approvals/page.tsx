'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { ShieldCheck, Search, X } from 'lucide-react';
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
import { formatDateTime, formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';
import { useApprovalRuleOptions, useUserOptions } from '@/features/reference/use-options';

type BadgeTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'signal';

const requestsResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      organizationId: z.string(),
      ruleId: z.string(),
      requesterId: z.string(),
      amount: z.string(),
      status: z.string(),
      decisionBy: z.string().nullable(),
      decisionReason: z.string().nullable(),
      decidedAt: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
});

const createRequestSchema = z.object({
  ruleId: z.string().uuid(),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
});

const decisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(2).max(500).optional(),
});

type ApprovalRequest = z.infer<typeof requestsResponseSchema>['items'][number];

const STATUS_BADGE: Record<string, BadgeTone> = {
  pending: 'neutral',
  approved: 'ok',
  rejected: 'danger',
};

function ApprovalsContent() {
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [decisionModal, setDecisionModal] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const canDecide = useCan('approval.decide');
  const { rules: ruleOptions, label: ruleLabel } = useApprovalRuleOptions();
  const { name: userName } = useUserOptions();

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/approval-requests', requestsResponseSchema);
      setRequests(res.items);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      else throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const filtered = useMemo(() => {
    if (!search.trim()) return requests;
    const q = search.toLowerCase();
    return requests.filter((r) => r.amount.toLowerCase().includes(q) || r.status.toLowerCase().includes(q));
  }, [requests, search]);

  const onCreate = (values: z.infer<typeof createRequestSchema>) => {
    setFormError(null);
    void api
      .post('/approval-requests', values)
      .then(() => {
        setModalOpen(false);
        return loadRequests();
      })
      .catch((err) => {
        if (err instanceof ApiError) setFormError(err.userMessage);
        else setFormError('Unable to create approval request');
      });
  };

  const decide = async (id: string, decision: 'approve' | 'reject', reason: string) => {
    try {
      await api.post(`/approval-requests/${id}/decision`, { decision, reason });
      setDecisionModal(null);
      await loadRequests();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to decide approval');
    }
  };

  return (
    <div>
      <PageHeader
        title="Approvals"
        description="Create approval requests and approve or reject them."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setModalOpen(true)}>
              <ShieldCheck className="mr-1.5 size-4" /> Request approval
            </Button>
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
            placeholder="Search by amount or status..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">
          Showing <span className="font-semibold text-ink">{filtered.length}</span> requests
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading approvals...</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title={search ? 'No matching requests' : 'No approval requests yet'}
          action={
            !search ? (
              <Button onClick={() => setModalOpen(true)}>Request your first approval</Button>
            ) : undefined
          }
        >
          {search ? 'Try adjusting your search.' : 'Requests you create will appear here.'}
        </EmptyState>
      ) : (
        <Sheet className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-rail bg-sunken/40 text-xs font-semibold uppercase tracking-wider text-ink-soft">
                <tr>
                  <th className="px-5 py-3.5">Rule</th>
                  <th className="px-5 py-3.5 text-right">Amount</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Decided by</th>
                  <th className="px-5 py-3.5">Decided at</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rail">
                {filtered.map((r) => (
                  <tr key={r.id} className="transition-colors hover:bg-sunken/20">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-ink">{ruleLabel(r.ruleId)}</div>
                      <div className="text-xs text-ink-soft">
                        Requested {formatDateTime(r.createdAt)}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono text-ink-soft">
                      {formatNpr(r.amount)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <Badge tone={STATUS_BADGE[r.status] ?? 'neutral'}>{r.status}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {userName(r.decisionBy)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-ink-soft">
                      {r.decidedAt ? formatDateTime(r.decidedAt) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      {r.status === 'pending' && canDecide ? (
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => setDecisionModal(r.id)}>
                            Approve
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => setDecisionModal(r.id)}>
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-ink-faint">—</span>
                      )}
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
                <SheetTitle>Request approval</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Ask an approver to authorize an amount against an approval rule.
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
                    ruleId: fd.get('ruleId') as string,
                    amount: fd.get('amount') as string,
                  });
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Approval rule">
                  {(c) => (
                    <select
                      {...c}
                      name="ruleId"
                      required
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose a rule</option>
                      {ruleOptions.map((rule) => (
                        <option key={rule.id} value={rule.id}>
                          {rule.ruleName} · {rule.ruleType}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Amount">
                  {(c) => <Input {...c} type="number" step="0.01" name="amount" required />}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Request approval</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}

      {decisionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Decide approval</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">Approve or reject this request.</p>
              </div>
              <button
                type="button"
                onClick={() => setDecisionModal(null)}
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
                  void decide(decisionModal!, fd.get('decision') as any, fd.get('reason') as string);
                }}
                noValidate
                className="space-y-4"
              >
                <Field label="Decision">
                  {(c) => (
                    <select {...c} name="decision" required className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="approve">Approve</option>
                      <option value="reject">Reject</option>
                    </select>
                  )}
                </Field>
                <Field label="Reason">
                  {(c) => <Input {...c} placeholder="Reason for the decision" name="reason" required />}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setDecisionModal(null)}>
                    Cancel
                  </Button>
                  <Button type="submit">Decide</Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ApprovalsPage() {
  return (
    <RequirePermission anyOf={['approval.manage_rules', 'approval.decide']}>
      <ApprovalsContent />
    </RequirePermission>
  );
}
