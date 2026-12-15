'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@/lib/zod-resolver';
import { z } from 'zod';
import { uuidSchema } from '@scms/schemas';
import { MessageSquare, Star, Plus, Send, X } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { ProductThumb } from '@/components/product-thumb';
import { Alert } from '@/components/ui/alert';
import { ListSkeleton } from '@/components/ui/skeleton';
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
import { useCan, useUser } from '@/providers/auth';
import { useOrderOptions } from '@/features/reference/use-options';
import { useLiveRefresh } from '@/providers/live';

const reviewsResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      productId: z.string(),
      productName: z.string(),
      orderId: z.string().nullable(),
      reviewerName: z.string(),
      rating: z.number().int().min(1).max(5),
      comment: z.string().nullable(),
      reply: z.string().nullable(),
      ownProduct: z.boolean(),
      createdAt: z.string(),
    }),
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

type Review = z.infer<typeof reviewsResponseSchema>['data'][number];

const createReviewSchema = z.object({
  productId: uuidSchema,
  orderId: uuidSchema.optional(),
  reviewerName: z.string().min(2).max(120),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(1000).optional(),
});

type CreateReviewInput = z.input<typeof createReviewSchema>;

const replyReviewSchema = z.object({
  reviewerName: z.string().min(2).max(120),
  comment: z.string().min(2).max(1000),
});

type ReplyReviewInput = z.input<typeof replyReviewSchema>;

function RatingStars({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-1 text-amber-500">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} size={14} className={star <= rating ? 'fill-amber-500' : 'text-amber-200'} />
      ))}
    </div>
  );
}

function ReviewsContent() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [replyModal, setReplyModal] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canWrite = useCan('review.write');
  const canReply = useCan('review.reply');
  const myOrganizationId = useUser().organization?.id;
  const { orders: orderOptions, byId: orderById, label: orderLabel } = useOrderOptions();
  const productOptions = useMemo(
    () => [...new Map(
      orderOptions
        .filter((o) => o.buyerOrganizationId === myOrganizationId)
        .flatMap((o) => o.lines ?? [])
        .map((line) => [line.productId, line]),
    ).values()],
    [orderOptions, myOrganizationId],
  );

  const reviewForm = useForm<CreateReviewInput>({
    resolver: zodResolver(createReviewSchema),
    defaultValues: { productId: '', orderId: '', reviewerName: '', rating: 5, comment: '' },
    mode: 'onTouched',
  });

  const replyForm = useForm<ReplyReviewInput>({
    resolver: zodResolver(replyReviewSchema),
    defaultValues: { reviewerName: '', comment: '' },
    mode: 'onTouched',
  });

  const { register: rRegister, handleSubmit: rHandleSubmit, reset: rReset, formState: rFormState } = reviewForm;
  const { errors: rErrors, isSubmitting: rIsSubmitting } = rFormState;
  const { register: rrRegister, handleSubmit: rrHandleSubmit, reset: rrReset, formState: rrFormState } = replyForm;
  const { errors: rrErrors, isSubmitting: rrIsSubmitting } = rrFormState;

  const loadReviews = useCallback(async () => {
    setFailure(null);
    try {
      const res = await api.get('/reviews', reviewsResponseSchema);
      // reviewsResponseSchema wraps in {data, meta}, but the communication service may return a flat array
      const data = Array.isArray(res) ? res : res.data;
      setReviews(data);
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
    } finally {
      setLoading(false);
    }
  }, []);
  useLiveRefresh(loadReviews);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const filtered = useMemo(() => reviews, [reviews]);

  const onCreate = rHandleSubmit(async (values) => {
    setFormError(null);
    setCreating(true);
    try {
      await api.post('/reviews', values);
      rReset();
      setModalOpen(false);
      await loadReviews();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to submit review');
    } finally {
      setCreating(false);
    }
  });

  const onReply = rrHandleSubmit(async (values) => {
    if (!replyModal) return;
    setFormError(null);
    try {
      await api.post(`/reviews/${replyModal}/reply`, values);
      rrReset();
      setReplyModal(null);
      await loadReviews();
    } catch (err) {
      if (err instanceof ApiError) setFormError(err.userMessage);
      else setFormError('Unable to post reply');
    }
  });

  return (
    <div>
      <PageHeader
        title="Product Reviews"
        description="Read and write reviews for products you have purchased."
        actions={
          canWrite && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Write a review
            </Button>
          )
        }
      />

      {failure && <Alert tone="danger">{failure.userMessage}</Alert>}

      {loading ? (
        <ListSkeleton label="Loading reviews..." />
      ) : filtered.length === 0 ? (
        <EmptyState icon={MessageSquare} title="No reviews yet">
          Share your experience with products you have purchased.
        </EmptyState>
      ) : (
        <div className="rounded-sm border border-rail bg-surface divide-y divide-rail">
          {filtered.map((review) => (
            <div key={review.id} className="p-5">
              <div className="flex items-start gap-3 mb-2">
                <div className="flex items-center gap-1">
                  <RatingStars rating={review.rating} />
                </div>
                <span className="ml-auto text-xs text-ink-soft">{formatDateTime(review.createdAt)}</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <ProductThumb productId={review.productId} />
                <span className="font-medium text-ink">{review.reviewerName}</span>
                <span className="text-xs text-ink-faint">
                  · {review.productName}
                </span>
                {review.orderId && (
                  <span className="text-xs text-ink-faint">
                    · {orderById.get(review.orderId)?.orderNumber ?? orderLabel(review.orderId)}
                  </span>
                )}
              </div>
              {review.comment && (
                <p className="mt-2 text-sm text-ink-soft leading-relaxed">{review.comment}</p>
              )}
              {review.reply && (
                <div className="mt-3 pt-3 border-t border-rail bg-sunken/30 rounded-sm p-3">
                  <p className="text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1">
                    Seller reply
                  </p>
                  <p className="text-sm text-ink-soft">{review.reply}</p>
                </div>
              )}
              {!review.reply && canReply && review.ownProduct && (
                <Button
                  size="sm"
                  variant="secondary"
                  key={review.id}
                  onClick={() => setReplyModal(review.id)}
                  className="mt-3"
                >
                  Reply
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Write a Review</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">
                  Share your experience with a product.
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
              <form onSubmit={onCreate} noValidate className="space-y-4">
                <Field label="Product" error={rErrors.productId?.message}>
                  {(c) => (
                    <select
                      {...c}
                      {...rRegister('productId')}
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">Choose a product</option>
                      {productOptions.map((product) => (
                        <option key={product.productId} value={product.productId}>
                          {product.name} — {product.sku}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Order (optional)" error={rErrors.orderId?.message}>
                  {(c) => (
                    <select
                      {...c}
                      {...rRegister('orderId', { setValueAs: (v: string) => v || undefined })}
                      className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">No specific order</option>
                      {orderOptions.map((order) => (
                        <option key={order.id} value={order.id}>
                          {order.orderNumber} · {order.status}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Your name" error={rErrors.reviewerName?.message}>
                  {(c) => (
                    <Input {...c} {...rRegister('reviewerName')} placeholder="Your name" required />
                  )}
                </Field>
                <Field label="Rating">
                  {(c) => (
                    <select {...c} {...rRegister('rating', { valueAsNumber: true })} className="h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} star{n === 1 ? '' : 's'}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Comment (optional)">
                  {(c) => (
                    <textarea
                      {...c}
                      {...rRegister('comment')}
                      placeholder="Tell us what you thought..."
                      className="h-32 rounded-sm border border-rail-strong bg-surface px-3 py-2 text-sm text-ink"
                    />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={rIsSubmitting || creating}>
                    Submit review
                  </Button>
                </SheetFooter>
              </form>
            </SheetBody>
          </div>
        </div>
      )}

      {replyModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl border border-rail-strong bg-surface shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-md">
            <SheetHeader className="flex flex-row items-center justify-between">
              <div>
                <SheetTitle>Reply to Review</SheetTitle>
                <p className="mt-1 text-xs text-ink-soft">Post a public reply to this review.</p>
              </div>
              <button
                type="button"
                onClick={() => setReplyModal(null)}
                className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </SheetHeader>

            <SheetBody>
              {formError && <Alert tone="danger" className="mb-4">{formError}</Alert>}
              <form onSubmit={onReply} noValidate className="space-y-4">
                <Field label="Your name">
                  {(c) => (
                    <Input {...c} {...rrRegister('reviewerName')} placeholder="Your name" required />
                  )}
                </Field>
                <Field label="Reply">
                  {(c) => (
                    <textarea
                      {...c}
                      {...rrRegister('comment')}
                      placeholder="Your reply..."
                      className="h-32 rounded-sm border border-rail-strong bg-surface px-3 py-2 text-sm text-ink"
                    />
                  )}
                </Field>
                <SheetFooter className="border-t border-rail pt-4 flex justify-end gap-3">
                  <Button type="button" variant="secondary" onClick={() => setReplyModal(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={rrIsSubmitting}>
                    Post reply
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

export default function ReviewsPage() {
  return (
    <RequirePermission anyOf={['review.write', 'review.reply', 'product.view']}>
      <ReviewsContent />
    </RequirePermission>
  );
}
