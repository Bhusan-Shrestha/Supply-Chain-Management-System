import Link from 'next/link';
import { Logo } from '@/components/ui/logo';
import { LegalLinks } from '@/features/legal/legal-links';

export type LegalSection = { heading: string; text?: string[]; items?: string[]; note?: string };

export function LegalPage({ title, sections }: { title: string; sections: readonly LegalSection[] }) {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="flex items-center justify-between border-b border-rail bg-surface px-6 py-4 sm:px-10">
        <Link href="/" aria-label="SCMS home"><Logo /></Link>
        <Link href="/" className="text-sm font-medium text-ink-soft hover:text-ink">Back to home</Link>
      </header>
      <main id="main" className="mx-auto max-w-[calc(50%+21rem)] px-6 py-12">
        <h1 className="font-display text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-ink-faint">Last updated: 15 December 2026</p>
        {sections.map(({ heading, text, items, note }, i) => (
          <section key={heading} className="mt-8">
            <h2 className="text-lg font-semibold">{i + 1}. {heading}</h2>
            {text?.map((paragraph) => <p key={paragraph} className="mt-2 text-ink-soft">{paragraph}</p>)}
            {items && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">
                {items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            )}
            {note && <p className="mt-2 text-ink-soft">{note}</p>}
          </section>
        ))}
      </main>
      <footer className="border-t border-rail px-6 py-6 text-sm text-ink-soft">
        <LegalLinks />
      </footer>
    </div>
  );
}
