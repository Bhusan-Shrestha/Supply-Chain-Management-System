'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RequirePermission } from '@/features/auth/guards';
import { api } from '@/lib/api';
import { formatNpr } from '@/lib/format';
import { ApiError } from '@/lib/problem';

const priceQuoteSchema = z.object({
  productId: z.string().uuid(),
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  quantity: z.number(),
  unitPrice: z.string(),
  lineSubtotal: z.string(),
  vatApplicable: z.boolean(),
  vatRate: z.string(),
  vatAmount: z.string(),
  lineTotal: z.string(),
  moq: z.number(),
  tierApplied: z.string().nullable(),
});

const quoteInputSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.coerce.number().int().positive(),
});

type QuoteInput = z.input<typeof quoteInputSchema>;
type PriceQuote = z.infer<typeof priceQuoteSchema>;

function QuotesContent() {
  const [quote, setQuote] = useState<PriceQuote | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [calculating, setCalculating] = useState(false);

  const form = useForm<QuoteInput>({
    resolver: zodResolver(quoteInputSchema),
    defaultValues: { productId: '', quantity: 1 },
    mode: 'onTouched',
  });
  const { register, handleSubmit, formState } = form;

  const onCalculate = handleSubmit(async (values) => {
    setFailure(null);
    setQuote(null);
    setCalculating(true);
    try {
      const result = await api.post('/price-quote', values, priceQuoteSchema);
      setQuote(result);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err.userMessage);
      else setFailure('Unable to calculate price');
    } finally {
      setCalculating(false);
    }
  });

  return (
    <div>
      <PageHeader
        title="Price Quote"
        description="Calculate the server-validated price for one of your products."
      />

      {failure && <Alert tone="danger" className="mb-6">{failure}</Alert>}

      <form onSubmit={onCalculate} noValidate className="max-w-xl space-y-4 rounded-sm border border-rail bg-surface p-5">
        <Field label="Product ID" error={formState.errors.productId?.message}>
          {(c) => (
            <Input {...c} {...register('productId')} placeholder="Product UUID" required />
          )}
        </Field>
        <Field label="Quantity" error={formState.errors.quantity?.message}>
          {(c) => (
            <Input
              {...c}
              {...register('quantity', { valueAsNumber: true })}
              type="number"
              min={1}
              required
            />
          )}
        </Field>
        <Button type="submit" loading={calculating || formState.isSubmitting}>
          Calculate quote
        </Button>
      </form>

      {quote && (
        <section className="mt-6 max-w-xl rounded-sm border border-rail bg-surface p-5" aria-live="polite">
          <h2 className="font-display text-xl">{quote.name}</h2>
          <p className="mt-1 text-sm text-ink-soft">{quote.sku} · {quote.quantity} {quote.unit}</p>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-ink-soft">Unit price</dt>
              <dd>{formatNpr(quote.unitPrice)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-soft">Subtotal</dt>
              <dd>{formatNpr(quote.lineSubtotal)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-soft">VAT</dt>
              <dd>{formatNpr(quote.vatAmount)}</dd>
            </div>
            <div className="flex justify-between gap-4 border-t border-rail pt-2 font-semibold">
              <dt>Total</dt>
              <dd>{formatNpr(quote.lineTotal)}</dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}

export default function QuotesPage() {
  return (
    <RequirePermission anyOf={['product.view', 'product.create']}>
      <QuotesContent />
    </RequirePermission>
  );
}
