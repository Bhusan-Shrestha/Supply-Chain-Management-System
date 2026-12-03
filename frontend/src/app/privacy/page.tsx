import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/ui/logo';

export const metadata = {
  title: 'Privacy policy',
};

export default function PrivacyPage() {
  return (
    <main className="min-h-dvh bg-paper px-6 py-8 text-ink">
      <div className="mx-auto max-w-3xl">
        <Link href="/" aria-label="SCMS home">
          <Logo />
        </Link>
        <Link
          href="/register"
          className="mt-8 inline-flex items-center gap-2 text-sm font-medium text-ink underline underline-offset-4"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Back to registration
        </Link>
        <article className="mt-16 max-w-2xl">
          <p className="font-mono text-sm text-ink-faint">Legal</p>
          <h1 className="mt-3 font-display text-5xl">Privacy policy</h1>
          <p className="mt-5 text-ink-soft">Last updated: November 8, 2026</p>
          <div className="mt-10 space-y-8">
            <section>
              <h2 className="font-display text-2xl">Information we collect</h2>
              <p className="mt-3 text-ink-soft">
                SCMS collects account, organization, order, inventory, shipment, payment and
                support information needed to provide the service. We also collect technical
                information required for security, reliability and audit records.
              </p>
            </section>
            <section>
              <h2 className="font-display text-2xl">How we use information</h2>
              <p className="mt-3 text-ink-soft">
                We use information to authenticate users, enforce organization permissions,
                process supply chain workflows, provide support, prevent abuse and meet legal
                obligations. We do not sell personal information.
              </p>
            </section>
            <section>
              <h2 className="font-display text-2xl">Retention and security</h2>
              <p className="mt-3 text-ink-soft">
                We retain records for as long as needed for the service, legal requirements and
                auditability. Access controls, encryption in transit, secret handling and audit
                records are used to protect the system. No online service can promise absolute
                security.
              </p>
            </section>
            <section>
              <h2 className="font-display text-2xl">Your choices</h2>
              <p className="mt-3 text-ink-soft">
                Contact the SCMS administrator for access, correction or deletion requests. Some
                records may need to be retained to meet legal or contractual requirements.
              </p>
            </section>
          </div>
        </article>
        <Link className="mt-12 inline-block text-sm text-ink underline" href="/terms">
          Terms and conditions
        </Link>
      </div>
    </main>
  );
}
