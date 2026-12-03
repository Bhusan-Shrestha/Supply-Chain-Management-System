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
import { SheetBody, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { useCan } from '@/providers/auth';

const tradeRulesResponseSchema = z.array(
 z.object({
   id: z.string(),
   sellerOrganizationType: z.string(),
   buyerOrganizationType: z.string(),
   allowed: z.boolean(),
   reason: z.string().nullable(),
 }),
);

type TradeRule = z.infer<typeof tradeRulesResponseSchema>[number];

const createTradeRuleSchema = z.object({
 sellerOrganizationType: z.enum(['manufacturer', 'wholesaler', 'retailer']),
 buyerOrganizationType: z.enum(['manufacturer', 'wholesaler', 'retailer', 'customer']),
 allowed: z.boolean().default(true),
});

type CreateTradeRuleInput = z.input<typeof createTradeRuleSchema>;

function TradeRulesContent() {
  const [rules, setRules] = useState<TradeRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canCreate = useCan('platform.organization.review');

  const ruleForm = useForm<CreateTradeRuleInput>({
    resolver: zodResolver(createTradeRuleSchema),
    defaultValues: {
      sellerOrganizationType: 'manufacturer',
      buyerOrganizationType: 'wholesaler',
      allowed: true,
    },
    mode: 'onTouched',
  });

  const { register, handleSubmit, reset, formState } = ruleForm;
  const { isSubmitting } = formState;

  const ROLE_LABELS: Record<string, string> = {
    manufacturer: 'Manufacturer',
    wholesaler: 'Wholesaler',
    retailer: 'Retailer',
    customer: 'Customer',
    platform: 'Platform',
  };

  const loadRules = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      const res = await api.get('/trade-rules', tradeRulesResponseSchema);
      setRules(res);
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
      (r) =>
        r.sellerOrganizationType.toLowerCase().includes(q) ||
        r.buyerOrganizationType.toLowerCase().includes(q),
    );
  }, [rules, search]);

  const onCreate = handleSubmit(async (values) => {
    setFormError(null);
    setCreating(true);
    try {
      await api.post('/trade-rules', values);
      reset();
      setModalOpen(false);
      await loadRules();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to create trade rule');
    } finally {
      setCreating(false);
    }
  });

  const toggle = async (id: string, enabled: boolean) => {
    try {
      await api.patch(`/trade-rules/${id}`, { allowed: !enabled });
      await loadRules();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    }
  };

  return (
    <div>
      <PageHeader
        title="Trade Rules"
        description="Define which organization types can trade with each other."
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
            placeholder="Search by seller or buyer..."
            className="h-10 w-full rounded-sm border border-rail-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-signal focus:outline-none"
          />
        </div>
        <p className="text-xs text-ink-soft">{filtered.length} trade rule{filtered.length !== 1 ? 's' : ''}</p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-soft">Loading trade rules...</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="No trade rules">
          Add your first trade rule.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((rule) => (
            <div key={rule.id} className="p-4">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">
                      {ROLE_LABELS[rule.sellerOrganizationType] ?? rule.sellerOrganizationType}
                    </span>
                    <span className="text-xs text-ink-soft">→</span>
                    <span className="font-medium text-ink">
                      {ROLE_LABELS[rule.buyerOrganizationType] ?? rule.buyerOrganizationType}
                    </span>
                  </div>
                  <p className="text-sm text-ink-soft font-mono">{rule.id.slice(0, 8)}</p>
                </div>
                <div className="flex items-end gap-2">
                  <Badge
                    tone={rule.allowed ? 'ok' : 'neutral'}
                    className="text-xs"
                  >
                    {rule.allowed ? 'Enabled' : 'Disabled'}
                  </Badge>
                  {canCreate && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void toggle(rule.id, rule.allowed)}
                    >
                      {rule.allowed ? 'Disable' : 'Enable'}
                    </Button>
                  )}
                </div>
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
                <SheetTitle>Add Trade Rule</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">Allow one org type to sell to another.</p>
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
                <Field label="Seller org type">
                  {(c) => (
                    <select {...c} {...register('sellerOrganizationType')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="manufacturer">Manufacturer</option>
                      <option value="wholesaler">Wholesaler</option>
                      <option value="retailer">Retailer</option>
                    </select>
                  )}
                </Field>
                <Field label="Buyer org type">
                  {(c) => (
                    <select {...c} {...register('buyerOrganizationType')} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      <option value="manufacturer">Manufacturer</option>
                      <option value="wholesaler">Wholesaler</option>
                      <option value="retailer">Retailer</option>
                      <option value="customer">Customer</option>
                    </select>
                  )}
                </Field>
                <label className="flex items-center gap-2 text-sm text-ink-soft">
                  <input type="checkbox" {...register('allowed')} className="size-4 accent-[var(--signal)]" />
                  <span>Enabled</span>
                </label>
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

export default function TradeRulesPage() {
  return (
    <RequirePermission anyOf={['org.view', 'platform.organization.review']}>
      <TradeRulesContent />
    </RequirePermission>
  );
}
