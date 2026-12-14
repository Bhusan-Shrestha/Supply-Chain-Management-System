import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
      {/* The 18rem basis makes the actions wrap below instead of crushing the text on phones. */}
      <div className="min-w-0 flex-[1_1_18rem]">
        <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-ink-soft">{description}</p>}
      </div>
      {actions}
    </header>
  );
}
