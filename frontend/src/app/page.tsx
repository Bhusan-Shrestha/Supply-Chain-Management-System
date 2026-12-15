import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Boxes, Check, ClipboardList, Factory, FileBarChart, Menu, MessageSquare, ShieldCheck, Store, Truck, Warehouse } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { HomeAuthLinks } from '@/features/auth/home-auth-links';
import { LegalLinks } from '@/features/legal/legal-links';
import { cn } from '@/lib/cn';

export const metadata: Metadata = { title: 'SCMS · Supply chain management for Nepal' };

const SECTIONS = [
  ['#features', 'Features'],
  ['#how', 'How it works'],
  ['#about', 'About'],
  ['#start', 'Get started'],
] as const;

const FEATURES = [
  { icon: ClipboardList, title: 'Orders', text: 'Cart, approval, processing, shipping and receipt, with a full history on every order.' },
  { icon: Boxes, title: 'Inventory and batches', text: 'Stock on hand and reserved, batch numbers, manufacture and expiry dates.' },
  { icon: Factory, title: 'Production', text: 'Bills of materials and production runs that turn raw materials into finished goods.' },
  { icon: Truck, title: 'Shipments and tracking', text: 'Assign a carrier, dispatch and follow each order until it arrives.' },
  { icon: MessageSquare, title: 'Chat', text: 'Talk to suppliers and buyers, and share products right in the conversation.' },
  { icon: ShieldCheck, title: 'Returns, claims and reviews', text: 'Report problems, get a decision and rate what you bought.' },
  { icon: FileBarChart, title: 'Reports', text: 'Dashboards, plus PDF and Excel exports of orders and inventory.' },
  { icon: Store, title: 'Marketplace', text: 'Buy from verified suppliers. Trade rules decide who can sell to whom.' },
];

const ROLES = [
  { icon: Factory, title: 'Manufacturer', text: 'Lists products, buys raw materials, records production and sells to wholesalers.' },
  { icon: Warehouse, title: 'Wholesaler', text: 'Buys from manufacturers, holds stock and supplies retailers.' },
  { icon: Store, title: 'Retailer', text: 'Orders from wholesalers, confirms receipt, requests returns and writes reviews.' },
];

const ORDER_STEPS = ['Pending', 'Approved', 'Processing', 'Shipped', 'Received', 'Completed'];

const STEPS = ['Register your business', 'Add products or browse the marketplace', 'Place and approve orders', 'Ship, track and confirm receipt'];

const PROOF = ['Prices in rupees with 13% VAT', 'For manufacturers, wholesalers and retailers', 'PDF and Excel reports'];

const REASONS = [
  ['One record for both sides', 'Buyer and seller see the same order, its status and its full history, so there is less to argue about.'],
  ['Stock you can trust', 'On hand and reserved are counted separately, with batch numbers and expiry dates.'],
  ['Built for Nepal', 'Prices in rupees, 13% VAT, PAN/VAT registration and addresses by province, district and local level.'],
  ['Problems have a place', 'Returns, claims and reviews stay attached to the order they came from.'],
] as const;

const heading = 'font-display text-3xl text-ink sm:text-4xl';
const section = 'scroll-mt-20 px-6 py-16 sm:px-10 lg:px-16';

export default function HomePage() {
  return (
    <div id="top" className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-40 border-b border-rail bg-surface/95 backdrop-blur">
        <nav aria-label="Main" className="flex h-16 items-center justify-between gap-3 px-6 sm:px-10 lg:px-16">
          <a href="#top" aria-label="SCMS home"><Logo /></a>
          <ul className="hidden gap-6 text-sm font-medium text-ink-soft md:flex">
            {SECTIONS.map(([href, label]) => (
              <li key={href}><a href={href} className="hover:text-ink">{label}</a></li>
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <HomeAuthLinks />
            <details className="relative md:hidden">
              <summary aria-label="Menu" className="list-none rounded-sm p-2 text-ink-soft hover:bg-sunken"><Menu className="size-5" /></summary>
              <ul className="absolute right-0 mt-2 w-44 rounded-md border border-rail bg-surface p-2 text-sm shadow-lg">
                {SECTIONS.map(([href, label]) => (
                  <li key={href}><a href={href} className="block rounded-sm px-3 py-2 hover:bg-sunken">{label}</a></li>
                ))}
              </ul>
            </details>
          </div>
        </nav>
      </header>

      <main>
        <section className="mx-3 mt-3 rounded-2xl bg-hero px-5 py-12 text-hero-ink sm:mx-6 sm:mt-6 sm:px-8 lg:mx-10 lg:px-10">
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div>
            <h1 className="text-balance font-display text-5xl leading-[1.05] sm:text-6xl 2xl:text-7xl">
              Know where every order is, from factory to shop shelf
            </h1>
            <p className="mt-6 max-w-xl text-lg text-hero-soft sm:text-xl">
              SCMS is supply chain software that keeps your orders, stock, production and deliveries on one dashboard,
              so you can stop chasing updates by phone.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/register">Register your business</Link></Button>
              <Button asChild size="lg" variant="secondary"><Link href="/login">Sign in</Link></Button>
            </div>
            <ul className="mt-8 space-y-2 text-sm text-hero-soft">
              {PROOF.map((point) => (
                <li key={point} className="flex items-center gap-2">
                  <Check className="size-4 shrink-0 text-hero-ink" aria-hidden />
                  {point}
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:[perspective:2000px]">
            {['light', 'dark'].map((theme) => (
              <Image
                key={theme}
                src={`/dashboard-${theme}.png`}
                alt="SCMS dashboard with monthly revenue, active orders, stock value and an orders chart"
                width={2560}
                height={1600}
                sizes="(min-width: 1024px) 60vw, 100vw"
                className={`w-full rounded-lg border border-hero-rail shadow-2xl lg:[transform:rotateY(-7deg)_rotateX(2deg)] ${theme === 'light' ? 'dark:hidden' : 'hidden dark:block'}`}
              />
            ))}
          </div>
          </div>

          <ol aria-label="Who uses SCMS, in the order goods move" className="mt-14 grid gap-8 md:grid-cols-3 md:gap-0">
            {ROLES.map(({ icon: Icon, title, text }, i) => (
              <li key={title}>
                <div className="flex items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-md border border-hero-rail">
                    <Icon className="size-6" aria-hidden />
                  </span>
                  {i < ROLES.length - 1 && (
                    <span aria-hidden className="relative mr-3 hidden flex-1 border-t-2 border-dashed border-hero-rail md:block">
                      <span
                        className="absolute -top-[7px] left-0 size-3 rounded-[2px] bg-signal motion-safe:animate-[travel_4s_linear_infinite]"
                        style={{ animationDelay: `${i * 2}s` }}
                      />
                    </span>
                  )}
                </div>
                <h2 className="mt-4 text-lg font-semibold">{title}</h2>
                <p className="mt-1 max-w-xs text-sm text-hero-soft">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="features" className={section}>
          <h2 className={heading}>What you can do</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, text }) => {
              const lead = title === 'Orders';
              const wide = title === 'Inventory and batches';
              return (
                <li
                  key={title}
                  className={cn(
                    'flex flex-col rounded-lg border border-rail bg-surface p-6',
                    lead && 'border-hero bg-hero text-hero-ink sm:col-span-2 lg:row-span-2 lg:p-8',
                    wide && 'sm:col-span-2',
                  )}
                >
                  <Icon className={cn('size-6 text-signal', lead && 'size-9')} aria-hidden />
                  <h3 className={cn('mt-3 font-semibold', lead && 'font-display text-3xl')}>{title}</h3>
                  <p className={cn('mt-1 max-w-md text-sm text-ink-soft', lead && 'text-base text-hero-soft')}>{text}</p>
                  {lead && (
                    <ol aria-label="Order steps" className="mt-auto space-y-0 pt-8">
                      {ORDER_STEPS.map((step, i) => (
                        <li key={step} className="relative flex items-center gap-3 pb-3 text-sm last:pb-0">
                          {i < ORDER_STEPS.length - 1 && (
                            <span aria-hidden className="absolute left-[5px] top-3 h-full border-l-2 border-dashed border-hero-rail" />
                          )}
                          <span aria-hidden className="relative size-3 rounded-[2px] bg-signal" />
                          {step}
                        </li>
                      ))}
                    </ol>
                  )}
                  {wide && (
                    <ul className="mt-4 flex flex-wrap gap-2 text-sm">
                      {['On hand', 'Reserved', 'Available', 'Batch number', 'Expiry date'].map((field) => (
                        <li key={field} className="rounded-sm bg-signal-soft px-3 py-1">{field}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section id="how" className={section}>
          <h2 className={heading}>How it works</h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-4 sm:gap-0">
            {STEPS.map((step, i) => (
              <li key={step}>
                <div className="flex items-center">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-signal font-display text-xl text-signal-ink">
                    {i + 1}
                  </span>
                  {i < STEPS.length - 1 && <span aria-hidden className="hidden flex-1 border-t-2 border-dashed border-rail-strong sm:block" />}
                </div>
                <p className="mt-3 max-w-[14rem] font-medium">{step}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="about" className={`${section} grid items-center gap-12 lg:grid-cols-2`}>
          <div>
            <h2 className={heading}>About SCMS</h2>
            <p className="mt-4 max-w-2xl text-lg text-ink-soft">
              Supply chains often run on phone calls, paper ledgers and guesswork. SCMS is software that gives every
              business in the chain the same picture: what is in stock, what was ordered, what is on the way and what
              arrived.
            </p>
            <dl className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2">
              {REASONS.map(([title, text]) => (
                <div key={title} className="border-l-2 border-signal pl-4">
                  <dt className="font-semibold">{title}</dt>
                  <dd className="mt-1 text-sm text-ink-soft">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
          <figure className="w-full max-w-2xl justify-self-center">
            {['light', 'dark'].map((theme) => (
              <Image
                key={theme}
                src={`/tracking-${theme}.png`}
                alt="Order tracking in SCMS: every step from pending to completed, with carrier, tracking number and items"
                width={1104}
                height={1300}
                sizes="(min-width: 1024px) 520px, 100vw"
                className={`w-full rounded-lg border border-rail-strong shadow-xl ${theme === 'light' ? 'dark:hidden' : 'hidden dark:block'}`}
              />
            ))}
            <figcaption className="mt-3 text-center text-sm text-ink-faint">Order tracking, shown with demo data.</figcaption>
          </figure>
        </section>

        <section id="start" className={section}>
          <div className="rounded-lg bg-signal px-6 py-12 text-center text-signal-ink">
            <h2 className="font-display text-3xl">Bring SCMS to your business</h2>
            <p className="mx-auto mt-2 max-w-xl">Register your organization and manage your orders and stock in one place.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button asChild variant="secondary"><Link href="/register">Sign up</Link></Button>
              <Button asChild variant="secondary"><Link href="/login">Sign in</Link></Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rail bg-surface">
        <div className="grid gap-8 px-6 py-10 text-sm sm:grid-cols-3 sm:px-10 lg:px-16">
          <div>
            <Logo />
            <p className="mt-3 text-ink-soft">Supply chain management for manufacturers, wholesalers and retailers.</p>
          </div>
          <div>
            <h2 className="font-semibold">Explore</h2>
            <ul className="mt-2 space-y-1 text-ink-soft">
              {SECTIONS.map(([href, label]) => (
                <li key={href}><a href={href} className="hover:text-ink">{label}</a></li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="font-semibold">Account</h2>
            <ul className="mt-2 space-y-1 text-ink-soft">
              <li><Link href="/login" className="hover:text-ink">Sign in</Link></li>
              <li><Link href="/register" className="hover:text-ink">Register your business</Link></li>
              <li><Link href="/forgot-password" className="hover:text-ink">Forgot password</Link></li>
            </ul>
          </div>
        </div>
        <p className="border-t border-rail px-4 py-4 text-center text-xs text-ink-faint">
          © {new Date().getFullYear()} SCMS. Demo product photos from Wikimedia Commons, <a href="/products/CREDITS.md" className="underline">credits</a>.
        </p>
        <LegalLinks className="px-4 pb-4 text-xs text-ink-faint" />
      </footer>
    </div>
  );
}
