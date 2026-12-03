import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/ui/logo';

export const metadata = {
  title: 'Terms and conditions',
};

export default function TermsPage() {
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
          <h1 className="mt-3 font-display text-5xl">Terms and conditions</h1>
          <p className="mt-5 text-ink-soft">Last updated: November 8, 2026</p>
          <div className="mt-10 space-y-8">
            <section>
              <h2 className="font-display text-2xl">Using SCMS</h2>
              <p className="mt-3 text-ink-soft">
                SCMS is a business platform for managing supply chain operations. You must provide
                accurate account information, protect your credentials and use only the
                organizations and permissions assigned to you.
              </p>
            </section>
            <section>
              <h2 className="font-display text-2xl">Your responsibility</h2>
              <p className="mt-3 text-ink-soft">
                You are responsible for the data, prices, documents and instructions entered by
                your organization. Do not use SCMS for unlawful activity, unauthorized access,
                abuse, malware or attempts to bypass access controls.
              </p>
            </section>
            <section>
              <h2 className="font-display text-2xl">Service availability</h2>
              <p className="mt-3 text-ink-soft">
                We work to keep SCMS reliable, but maintenance, infrastructure failures and
                events outside our control may interrupt service. Operational records should be
                retained according to your organization&apos;s own policies.
              </p>
            </section>
            <section>
              <h2 className="font-display text-2xl">Changes and contact</h2>
              <p className="mt-3 text-ink-soft">
                We may update these terms as the service changes. The current version will be
                published here. Contact the SCMS administrator with questions about your account
                or organization agreement.
              </p>
            </section>
          </div>
        </article>
        <Link className="mt-12 inline-block text-sm text-ink underline" href="/privacy">
          Privacy policy
        </Link>
      </div>
    </main>
  );
}
