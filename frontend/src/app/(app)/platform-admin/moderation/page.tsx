'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import { PageHeader } from '@/components/shell/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { RequirePermission } from '@/features/auth/guards';
import { useCan } from '@/providers/auth';

const reviewSchema = z.object({
  id: z.string(),
  productId: z.string(),
  orderId: z.string(),
  reviewerId: z.string(),
  rating: z.number(),
  comment: z.string().nullable(),
  createdAt: z.string(),
});

const reviewsResponseSchema = z.object({
  data: z.array(reviewSchema),
});

const replySchema = z.strictObject({
  comment: z.string().trim().min(2).max(500),
});

type Review = z.infer<typeof reviewSchema>;

function ModerationContent() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [replying, setReplying] = useState<string | null>(null);
  const [replyComment, setReplyComment] = useState('');

  const canModerate = useCan('platform.review.moderate');

  const load = async () => {
    setLoading(true);
    setFailure(null);
    try {
      const response = await api.get('/reviews', reviewsResponseSchema);
      setReviews(response.data);
    } catch (error) {
      if (error instanceof ApiError) setFailure(error);
      else throw error;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onReply = async (reviewId: string, e: React.FormEvent) => {
    e.preventDefault();
    setReplying(reviewId);
    try {
      await api.post(`/reviews/${reviewId}/reply`, { comment: replyComment }, replySchema);
      setReplyComment('');
      setReplying(null);
      await load();
    } catch (error) {
      if (error instanceof ApiError) setFailure(error);
      else setFailure(new ApiError({ status: 0, code: 'reply_failed', title: 'Unable to post reply' }));
    } finally {
      setReplying(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Review moderation"
        description="Review and respond to customer product reviews."
      />
      {failure && (
        <Alert tone="danger" className="mb-6" reference={failure.requestId}>
          {failure.userMessage}
        </Alert>
      )}
      <Button variant="secondary" onClick={() => void load()}>
        Refresh
      </Button>

      <div className="overflow-x-auto mt-6">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className="border-b border-rail bg-sunken text-xs uppercase tracking-wide text-ink-faint">
            <tr>
              <th className="px-5 py-3 font-medium">Product</th>
              <th className="px-5 py-3 font-medium">Rating</th>
              <th className="px-5 py-3 font-medium">Comment</th>
              <th className="px-5 py-3 font-medium">Date</th>
              <th className="px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rail">
            {reviews.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-ink-soft">
                  No reviews found.
                </td>
              </tr>
            ) : (
              reviews.map((review) => (
                <tr key={review.id} className="transition-colors hover:bg-sunken/20">
                  <td className="px-5 py-4 font-medium text-mono text-xs">{review.productId}</td>
                  <td className="px-5 py-4">
                    <Badge tone="ok">{'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}</Badge>
                  </td>
                  <td className="px-5 py-4 text-ink-soft">{review.comment ?? 'No comment'}</td>
                  <td className="px-5 py-4 text-xs text-ink-soft">
                    {new Date(review.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-4 text-right">
                    {canModerate ? (
                      <form onSubmit={(e) => void onReply(review.id, e)} noValidate className="flex gap-2">
                        <Field label="Reply">
                          {({ id }) => (
                            <Input
                              id={id}
                              value={replyComment}
                              onChange={(e) => setReplyComment(e.target.value)}
                              placeholder="Write a reply…"
                              className="w-48"
                            />
                          )}
                        </Field>
                        <Button type="submit" loading={replying === review.id} disabled={replying === review.id || !replyComment}>
                          Send
                        </Button>
                      </form>
                    ) : (
                      <span className="text-xs text-ink-faint">No permission</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function ModerationPage() {
  return (
    <RequirePermission anyOf={['platform.review.moderate']}>
      <ModerationContent />
    </RequirePermission>
  );
}
