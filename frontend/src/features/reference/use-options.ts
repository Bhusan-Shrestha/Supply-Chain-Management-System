import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api';

/**
 * Small, cached option lists used by the "choose a product / order" selects.
 *
 * Forms used to ask for a raw UUID. That is unusable in practice: nobody
 * remembers a UUID, and a typo only fails after submit. Loading the names once
 * lets every form show a picker instead.
 */

const productOptionsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      sku: z.string(),
      unit: z.string(),
    }),
  ),
});

const orderOptionsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      orderNumber: z.string(),
      status: z.string(),
      total: z.string(),
    }),
  ),
});

const approvalRuleOptionsSchema = z.array(
  z.object({
    id: z.string(),
    ruleName: z.string(),
    ruleType: z.string(),
  }),
);

const userOptionsSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
    }),
  ),
});

export type ProductOption = z.infer<typeof productOptionsSchema>['data'][number];
export type OrderOption = z.infer<typeof orderOptionsSchema>['data'][number];
export type ApprovalRuleOption = z.infer<typeof approvalRuleOptionsSchema>[number];

/** Products of the signed-in organization, capped at the API page size. */
export function useProductOptions() {
  const query = useQuery({
    queryKey: ['options', 'products'],
    queryFn: ({ signal }) =>
      api.get('/products?limit=100', productOptionsSchema, { signal }),
    staleTime: 60_000,
  });

  const products = useMemo(() => query.data?.data ?? [], [query.data]);
  const byId = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  return {
    products,
    byId,
    isLoading: query.isLoading,
    /** Always returns a readable label, never the raw UUID. */
    label(productId: string) {
      const product = byId.get(productId);
      return product ? `${product.name} — ${product.sku}` : 'Unknown product';
    },
    name(productId: string) {
      return byId.get(productId)?.name ?? 'Unknown product';
    },
  };
}

/** Recent orders the signed-in user can see, newest first. */
export function useOrderOptions() {
  const query = useQuery({
    queryKey: ['options', 'orders'],
    queryFn: ({ signal }) =>
      api.get('/orders?limit=100', orderOptionsSchema, { signal }),
    staleTime: 60_000,
  });

  const orders = useMemo(() => query.data?.data ?? [], [query.data]);
  const byId = useMemo(() => new Map(orders.map((order) => [order.id, order])), [orders]);

  return {
    orders,
    byId,
    isLoading: query.isLoading,
    /** Always returns a readable label, never the raw UUID. */
    label(orderId: string) {
      const order = byId.get(orderId);
      return order ? `${order.orderNumber} · ${order.status}` : 'Unknown order';
    },
  };
}

/** Approval rules that a request can be raised against. */
export function useApprovalRuleOptions() {
  const query = useQuery({
    queryKey: ['options', 'approval-rules'],
    queryFn: ({ signal }) => api.get('/approval-rules', approvalRuleOptionsSchema, { signal }),
    staleTime: 60_000,
  });

  const rules = useMemo(() => query.data ?? [], [query.data]);
  const byId = useMemo(() => new Map(rules.map((rule) => [rule.id, rule])), [rules]);

  return {
    rules,
    byId,
    isLoading: query.isLoading,
    /** Always returns a readable label, never the raw UUID. */
    label(ruleId: string) {
      const rule = byId.get(ruleId);
      return rule ? `${rule.ruleName} · ${rule.ruleType}` : 'Unknown rule';
    },
  };
}

/**
 * People in the organization, used to show who decided something.
 * Needs `user.view`; without it the list stays empty and callers show a dash.
 */
export function useUserOptions() {
  const query = useQuery({
    queryKey: ['options', 'users'],
    queryFn: ({ signal }) => api.get('/users', userOptionsSchema, { signal }),
    staleTime: 60_000,
    retry: false,
  });

  const users = useMemo(() => query.data?.items ?? [], [query.data]);
  const byId = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);

  return {
    users,
    byId,
    /** Always returns a readable label, never the raw UUID. */
    name(userId: string | null | undefined) {
      if (!userId) return '—';
      return byId.get(userId)?.name ?? 'Team member';
    },
  };
}
