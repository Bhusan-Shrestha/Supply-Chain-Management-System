'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { ShieldCheck, Plus, Search, X } from 'lucide-react';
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
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const approvalRulesResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      permission: z.string(),
      threshold: z.string(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type ApprovalRule = z.infer<typeof approvalRulesResponseSchema>['data'][number];

const createApprovalRuleSchema = z.object({
  name: z.string().min(2).max(120),
  permission: z.string().min(1).max(100),
  threshold: z.string().regex(/^\d+(\.\d{1,2})?$/),
});

type CreateApprovalRuleInput = z.input<typeof createApprovalRuleSchema>;

function ApprovalRulesContent() {
  const [rules, setRules] = useState<ApprovalRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canView = useCan('org.view');
  const canCreate = useCan('approval.manage_rules');

  const ruleForm = useForm<CreateApprovalRuleInput>({
    resolver: zodResolver(createApprovalRuleSchema),
    defaultValues: { name: '', permission: 'order.approve', threshold: '100.00' },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = ruleForm;
  const { errors, isSubmitting } = formState;

  const loadRules = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get(
        '/approval-rules',
        approvalRulesResponseSchema,
      );
      const data = Array.isArray(res) ? res : res.data;
      setRules(data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const filtered = useMemo(() => {
    if (!search.trim()) return rules;
    const q = search.toLowerCase();
    return rules.filter(
      (r) => r.name.toLowerCase().includes(q) || r.permission.toLowerCase().includes(q),
    );
  }, [rules, search]);

  const onCreate = handleSubmit(async (values) => {
    setFormError(null);
    setCreating(true);
    try {
      await api.post('/approval-rules', values);
      reset();
      setModalOpen(false);
      await loadRules();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create approval rule');
    } finally {
      setCreating(false);
    }
  });

  return (
    <div>
      <PageHeader
        title="Approval Rules"
        description="Define approval thresholds for permissions across the platform."
        actions={
          canCreate && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Add rule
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
            placeholder="Search by name or permission..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">{filtered.length} approval rule{filtered.length !== 1 ? 's' : ''}</p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading approval rules...</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="No approval rules">
          Add your first approval rule.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((rule) => (
            <div key={rule.id} className="p-4">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <span className="font-medium text-ink">{rule.name}</span>
                  <p className="text-sm text-ink-soft font-mono">{rule.permission}</p>
                  <p className="text-sm text-ink-soft">Threshold: {rule.threshold}</p>
                </div>
                <span className="text-xs text-ink-soft font-mono">{rule.id.slice(0, 8)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-sm border border-rail-strong bg-surface shadow-xl">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Add Approval Rule</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">Set a threshold that requires approval.</p>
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
              <form onSubmit={onCreate} noValidate className="space-y-4">
                <Field label="Rule name">
                  {(c) => (
                    <Input {...c} {...register('name')} placeholder="e.g. Order approval limit" required />
                  )}
                </Field>
                <Field label="Permission">
                  {(c) => (
                    <Input {...c} {...register('permission')} placeholder="e.g. order.approve" required />
                  )}
                </Field>
                <Field label="Threshold amount (NPR)">
                  {(c) => (
                    <Input {...c} {...register('threshold')} type="number" step="0.01" required />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isSubmitting || creating}>
                    Add rule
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

export default function ApprovalRulesPage() {
  return (
    <RequirePermission anyOf={['org.view', 'approval.manage_rules']}>
      <ApprovalRulesContent />
    </RequirePermission>
  );
}
