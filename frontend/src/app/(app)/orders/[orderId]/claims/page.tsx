'use client';

import { formatDateTime } from '@/lib/format';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { z } from 'zod';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const claimSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  organizationId: z.string(),
  claimantId: z.string().nullable().optional(),
  reason: z.string(),
  amount: z.string().nullable().optional(),
  status: z.enum(['pending', 'approved', 'rejected']),
  decidedBy: z.string().nullable().optional(),
  decidedAt: z.string().nullable().optional(),
  createdAt: z.string(),
});

type Claim = z.infer<typeof claimSchema>;

const createClaimSchema = z.strictObject({
  reason: z.string().trim().min(2).max(1000),
  amount: z.string().regex(/^\d+\.\d{2}$/).optional(),
});

export default function OrderClaimsPage() {
  const params = useParams<{ orderId: string }>();
  const orderId = params.orderId;
  const canView = useCan('order.view');
  const canDecide = useCan('return.decide');

  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filing, setFiling] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const res = await api.get(`/orders/${orderId}/claims`, z.array(claimSchema));
        setClaims(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load claims');
      } finally {
        setLoading(false);
      }
    }
    if (canView) void load();
  }, [orderId, canView]);

  const fileClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await api.post(
        `/orders/${orderId}/claims`,
        { orderId, reason, amount: amount || undefined },
        claimSchema,
      );
      setReason('');
      setAmount('');
      const res = await api.get(`/orders/${orderId}/claims`, z.array(claimSchema));
      setClaims(res);
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError(err instanceof Error ? err.message : 'Failed to file claim');
    }
  };

  const decideClaim = async (claimId: string, decision: 'approve' | 'reject') => {
    setFiling(true);
    try {
      await api.post(`/claims/${claimId}/decide`, { decision });
      const res = await api.get(`/orders/${orderId}/claims`, z.array(claimSchema));
      setClaims(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to decide claim');
    } finally {
      setFiling(false);
    }
  };

  if (!canView) {
    return (
      <div className="py-12 text-center">
        <Alert tone="danger">You do not have permission to view claims.</Alert>
      </div>
    );
  }

  if (loading) return <ListSkeleton label="Loading claims..." />;
  if (errorMsg) return <Alert tone="danger">{errorMsg}</Alert>;

  return (
    <div>
      <PageHeader
        title="Claims & Disputes"
        description={`File or resolve claims for order ${orderId}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Refresh
            </Button>
          </div>
        }
      />

      <Card>
        <div className="p-5">
          <h3 className="text-sm font-semibold text-ink mb-4">File a New Claim</h3>
          <form onSubmit={fileClaim} className="space-y-3 max-w-md">
            <Field
              label="Reason"
              hint="Describe the issue (minimum 2 characters)."
              error={formError ?? undefined}
            >
              {({ id }) => (
                <textarea
                  id={id}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="What went wrong?"
                  className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint"
                />
              )}
            </Field>
            <Field label="Amount (optional)" hint="Format: 0.00">
              {({ id }) => (
                <Input
                  id={id}
                  type="text"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                />
              )}
            </Field>
            <Button type="submit" loading={filing} disabled={filing || reason.trim().length < 2}>
              File Claim
            </Button>
          </form>
        </div>
      </Card>

      <Card className="mt-6">
        <div className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-ink">Claims ({claims.length})</h3>
          </div>
          {claims.length === 0 ? (
            <p className="text-ink-soft text-sm">No claims filed for this order.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reason</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Filed</TableHead>
                  <TableHead className="w-48">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {claims.map((claim) => (
                  <TableRow key={claim.id}>
                    <TableCell>{claim.reason}</TableCell>
                    <TableCell>{claim.amount ?? '—'}</TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          claim.status === 'approved'
                            ? 'ok'
                            : claim.status === 'rejected'
                              ? 'danger'
                              : 'neutral'
                        }
                      >
                        {claim.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {formatDateTime(claim.createdAt)}
                    </TableCell>
                    <TableCell>
                      {claim.status === 'pending' && canDecide ? (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => decideClaim(claim.id, 'approve')}
                            loading={filing}
                            disabled={filing}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => decideClaim(claim.id, 'reject')}
                            loading={filing}
                            disabled={filing}
                          >
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-ink-soft text-xs">
                          {claim.status === 'pending' ? 'Pending decision' : 'Decided'}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </Card>
    </div>
  );
}
