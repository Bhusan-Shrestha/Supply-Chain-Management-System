import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Boxes, ClipboardList, Factory, FileBarChart, Menu, MessageSquare, ShieldCheck, Store, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { HomeAuthLinks } from '@/features/auth/home-auth-links';

export const metadata: Metadata = { title: 'SCMS · Supply chain management for Nepal' };

const SECTIONS = [
  ['#features', 'Features'],
  ['#how', 'How it works'],
  ['#products', 'Products'],
  ['#about', 'About'],
  ['#start', 'Get started'],
] as const;

const FEATURES = [
  { icon: Store, title: 'Marketplace', text: 'Buy from verified suppliers. Trade rules decide who can sell to whom.' },
  { icon: ClipboardList, title: 'Orders', text: 'Cart, approval, processing, shipping and receipt, with a full history on every order.' },
  { icon: Boxes, title: 'Inventory and batches', text: 'Stock on hand and reserved, batch numbers, manufacture and expiry dates.' },
  { icon: Factory, title: 'Production', text: 'Bills of materials and production runs that turn raw materials into finished goods.' },
  { icon: Truck, title: 'Shipments and tracking', text: 'Assign a carrier, dispatch and follow each order until it arrives.' },
  { icon: MessageSquare, title: 'Chat', text: 'Talk to suppliers and buyers, and share products right in the conversation.' },
  { icon: ShieldCheck, title: 'Returns, claims and reviews', text: 'Report problems, get a decision and rate what you bought.' },
  { icon: FileBarChart, title: 'Reports', text: 'Dashboards, plus PDF and Excel exports of orders and inventory.' },
];

const ROLES = [
  { title: 'Manufacturer', text: 'Lists products, buys raw materials, records production and sells to wholesalers.' },
  { title: 'Wholesaler', text: 'Buys from manufacturers, holds stock and supplies retailers.' },
  { title: 'Retailer', text: 'Orders from wholesalers, confirms receipt, requests returns and writes reviews.' },
];

const STEPS = ['Register your business', 'Add products or browse the marketplace', 'Place and approve orders', 'Ship, track and confirm receipt'];

const PHOTOS = [
  ['WHEAT-50KG', 'Wheat grain'],
  ['FLOUR-1KG', 'Wheat flour'],
  ['RICE-25KG', 'Rice'],
  ['SUGAR-1KG', 'Refined sugar'],
  ['BISCUIT-200G', 'Butter biscuits'],
  ['NOODLE-75G', 'Instant noodles'],
  ['CHEESE-200G', 'Yak cheese'],
  ['SOAP-100G', 'Herbal soap'],
] as const;

const photo = (name: string) => `/products/${name}.jpg`;
const heading = 'font-display text-3xl text-ink sm:text-4xl';
const section = 'mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6';

export default function HomePage() {
  return (
    <div id="top" className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-40 border-b border-rail bg-surface/95 backdrop-blur">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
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
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <div>
            <h1 className="font-display text-4xl leading-tight sm:text-5xl">From factory to shop shelf, in one place</h1>
            <p className="mt-4 max-w-xl text-lg text-ink-soft">
              SCMS connects manufacturers, wholesalers and retailers. Manage products, stock, orders and deliveries
              together, and see where every order is.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild><Link href="/register">Register your business</Link></Button>
              <Button asChild variant="secondary"><Link href="/login">Sign in</Link></Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {['WHEAT-50KG', 'BISCUIT-200G', 'CHEESE-200G', 'RICE-25KG'].map((name) => (
              <Image key={name} src={photo(name)} alt="" width={480} height={360} priority className="aspect-[4/3] w-full rounded-lg object-cover" />
            ))}
          </div>
        </section>

        <section id="features" className={section}>
          <h2 className={heading}>What you can do</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="rounded-md border border-rail bg-surface p-5">
                <Icon className="size-6 text-signal" aria-hidden />
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-ink-soft">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="how" className={section}>
          <h2 className={heading}>How it works</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step} className="border-t-2 border-signal pt-3">
                <span className="font-mono text-sm text-signal">Step {i + 1}</span>
                <p className="mt-1 font-medium">{step}</p>
              </li>
            ))}
          </ol>
          <ul className="mt-10 grid gap-4 sm:grid-cols-3">
            {ROLES.map((role) => (
              <li key={role.title} className="rounded-md bg-signal-soft p-5">
                <h3 className="font-semibold">{role.title}</h3>
                <p className="mt-1 text-sm text-ink-soft">{role.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="products" className={section}>
          <h2 className={heading}>Products traded on SCMS</h2>
          <p className="mt-2 text-ink-soft">Sample goods from our demo catalogue. Sign in to see current prices and stock.</p>
          <ul className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
            {PHOTOS.map(([name, label]) => (
              <li key={name} className="overflow-hidden rounded-md border border-rail bg-surface">
                <Image src={photo(name)} alt={label} width={480} height={360} className="aspect-[4/3] w-full object-cover" />
                <p className="p-3 text-sm font-medium">{label}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="about" className={`${section} grid items-center gap-10 lg:grid-cols-2`}>
          <Image src={photo('SUGAR-RAW-50KG')} alt="Raw sugar, traded in bulk" width={640} height={480} className="aspect-[4/3] w-full rounded-lg object-cover" />
          <div>
            <h2 className={heading}>About SCMS</h2>
            <p className="mt-4 text-ink-soft">
              Supply chains often run on phone calls, paper ledgers and guesswork. SCMS gives every business in the
              chain the same picture: what is in stock, what was ordered, what is on the way and what arrived.
            </p>
            <p className="mt-3 text-ink-soft">
              It is built around how trade works in Nepal: prices in rupees, 13% VAT, PAN/VAT registration and
              addresses by province, district and local level.
            </p>
          </div>
        </section>

        <section id="start" className={section}>
          <div className="rounded-lg bg-signal px-6 py-12 text-center text-signal-ink">
            <h2 className="font-display text-3xl">Start trading on SCMS</h2>
            <p className="mx-auto mt-2 max-w-xl">Register your organization, add your address and place your first order.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button asChild variant="secondary"><Link href="/register">Sign up</Link></Button>
              <Button asChild variant="secondary"><Link href="/login">Sign in</Link></Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rail bg-surface">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-3 sm:px-6">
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
          © {new Date().getFullYear()} SCMS. Photos from Wikimedia Commons, <a href="/products/CREDITS.md" className="underline">credits</a>.
        </p>
      </footer>
    </div>
  );
}
