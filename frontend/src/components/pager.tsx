'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** One page of `items`. The page is clamped, so filtering a list never leaves it on an empty page. */
export function pageOf<T>(items: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(page, 1), pages);
  return { rows: items.slice((current - 1) * size, current * size), page: current, pages };
}

export function usePaged<T>(items: T[], size = 10) {
  const [page, setPage] = useState(1);
  return { ...pageOf(items, page, size), total: items.length, setPage };
}

export function Pager({ page, pages, total, setPage }: { page: number; pages: number; total: number; setPage: (page: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 px-5 py-3 text-sm text-muted">
      <span>Page {page} of {pages} · {total} items</span>
      <span className="flex gap-2">
        <Button type="button" variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <Button type="button" variant="secondary" size="sm" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</Button>
      </span>
    </nav>
  );
}
