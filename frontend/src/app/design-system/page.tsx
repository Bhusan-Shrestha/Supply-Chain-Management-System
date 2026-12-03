import { Boxes, ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ThemeMenu } from '@/components/shell/theme-menu';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Logo } from '@/components/ui/logo';
import { PasswordInput, PasswordRequirements } from '@/components/ui/password-input';
import { RouteStepper } from '@/components/ui/route-stepper';
import { Select } from '@/components/ui/select';
import {
  Sheet,
  SheetBody,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { env } from '@/lib/env';

export const metadata: Metadata = { title: 'Design system' };

const COLORS = [
  ['spruce', 'Near-black structure: sidebar and sign-in panel'],
  ['paper', 'Warm white app background and surfaces'],
  ['surface', 'Sheets, fields'],
  ['sunken', 'Hover, table heads, quiet fills'],
  ['ink', 'Text'],
  ['ink-soft', 'Secondary text'],
  ['ink-faint', 'Hints'],
  ['rail', 'Lines and borders'],
  ['signal', 'Primary blue actions, links and active markers'],
  ['ok', 'Done, success'],
  ['warn', 'Needs attention'],
  ['danger', 'Errors, destructive actions'],
  ['info', 'Neutral notices'],
] as const;

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="border-t border-rail py-10">
      <h2 className="font-display text-3xl">{title}</h2>
      {note && <p className="mt-2 max-w-2xl text-ink-soft">{note}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

export default function DesignSystemPage() {
  if (!env.showDesignSystem) notFound();

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <header className="flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeMenu />
          <Button asChild variant="secondary" size="sm">
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      </header>

      <div className="py-12">
        <h1 className="font-display text-5xl md:text-6xl">Design system</h1>
        <p className="mt-3 max-w-2xl text-lg text-ink-soft">
          The pieces every screen is built from. Use these before making anything new, and add to
          this page when you do.
        </p>
      </div>

      <Section
        title="Color"
        note="Components use these names, never raw hex values. Dark mode swaps the values, so switch the theme above to check both."
      >
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COLORS.map(([name, use]) => (
            <li
              key={name}
              className="flex items-center gap-3 rounded-sm border border-rail bg-surface p-3"
            >
              <span
                className="size-10 shrink-0 rounded-sm border border-rail-strong"
                style={{ background: `var(--${name})` }}
              />
              <span className="min-w-0">
                <code className="block">{name}</code>
                <span className="block text-xs text-ink-soft">{use}</span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Type"
        note="Instrument Sans throughout. Headlines use its narrow width, like freight signage. A monospace face is reserved for identifiers people read out and copy."
      >
        <div className="space-y-5">
          <p className="font-display text-6xl">Order approved</p>
          <p className="font-display text-4xl">Stock by warehouse</p>
          <p className="font-display text-2xl">Pending approvals</p>
          <p className="max-w-prose">
            Body text is set at 15 pixels with generous line height, so a table of figures and a
            paragraph of explanation both stay easy to read on a warehouse tablet.
          </p>
          <p className="text-sm text-ink-soft">
            Order <code>ORD-20261015-000123</code> for batch <code>B2026/10-001</code>, SKU{' '}
            <code>BEAN-RAW-01</code>.
          </p>
        </div>
      </Section>

      <Section
        title="Buttons"
        note="Orange is for the one action that moves the work forward. Everything else is quieter."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button>Approve order</Button>
          <Button variant="secondary">Save draft</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="danger">Reject order</Button>
          <Button loading>Saving</Button>
          <Button disabled>Unavailable</Button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
        </div>
      </Section>

      <Section
        title="Form fields"
        note="Every field has a visible label, hint text where the rule is not obvious, and an error that says what to fix."
      >
        <div className="grid max-w-3xl gap-5 sm:grid-cols-2">
          <Field label="Email" hint="We send order updates here.">
            {(c) => <Input {...c} type="email" placeholder="you@example.com" />}
          </Field>
          <Field label="Mobile number" error="Enter a valid Nepal mobile number">
            {(c) => <Input {...c} defaultValue="98412" />}
          </Field>
          <Field label="District" optional>
            {(c) => (
              <Select {...c} defaultValue="">
                <option value="">Choose a district</option>
                <option>Kathmandu</option>
                <option>Lalitpur</option>
              </Select>
            )}
          </Field>
          <Field label="Locked field">
            {(c) => <Input {...c} disabled defaultValue="Set by your administrator" />}
          </Field>
          <div className="space-y-3 sm:col-span-2">
            <Field label="Password">{(c) => <PasswordInput {...c} defaultValue="Bean" />}</Field>
            <PasswordRequirements value="Bean" />
          </div>
        </div>
      </Section>

      <Section title="Feedback">
        <div className="grid gap-3 md:grid-cols-2">
          <Alert tone="info" title="Heads up">
            Prices are entered without VAT. VAT is added on the order.
          </Alert>
          <Alert tone="success" title="Order approved">
            The buyer has been notified.
          </Alert>
          <Alert tone="warning" title="Low stock">
            Raw beans are below the reorder level in Warehouse A.
          </Alert>
          <Alert
            tone="danger"
            title="Could not save"
            reference="3f2c9a1e-7b45-4d2a-9e10-aa51c0d3e8b7"
          >
            Something went wrong on our side. Try again.
          </Alert>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <Badge>Pending</Badge>
          <Badge tone="info" dot>
            Approved
          </Badge>
          <Badge tone="signal" dot>
            Processing
          </Badge>
          <Badge tone="ok" dot>
            Completed
          </Badge>
          <Badge tone="warn" dot>
            Overdue
          </Badge>
          <Badge tone="danger" dot>
            Rejected
          </Badge>
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <Sheet>
            <EmptyState
              icon={Boxes}
              title="No stock yet"
              action={<Button size="sm">Receive stock</Button>}
            >
              Receive stock into a warehouse and it will show up here.
            </EmptyState>
          </Sheet>
          <Sheet className="space-y-3 p-5">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </Sheet>
        </div>
      </Section>

      <Section
        title="Route"
        note="The product's one signature: a dashed route with square stops. Filled is behind you, orange is where you are, dashed is still to travel. It will track every order."
      >
        <div className="grid gap-8 md:grid-cols-2">
          <RouteStepper
            aria-label="Order progress, vertical"
            stops={[
              { id: 'a', label: 'Pending', description: 'Placed 14 Oct, 10:42', state: 'done' },
              { id: 'b', label: 'Approved', description: 'By the seller', state: 'done' },
              {
                id: 'c',
                label: 'Processing',
                description: 'Stock is being packed',
                state: 'current',
              },
              { id: 'd', label: 'Shipped', state: 'upcoming' },
              { id: 'e', label: 'Received', state: 'upcoming' },
            ]}
          />
          <RouteStepper
            orientation="horizontal"
            aria-label="Order progress, horizontal"
            stops={[
              { id: 'a', label: 'Pending', state: 'done' },
              { id: 'b', label: 'Approved', state: 'current' },
              { id: 'c', label: 'Shipped', state: 'upcoming' },
              { id: 'd', label: 'Received', state: 'upcoming' },
            ]}
          />
        </div>
      </Section>

      <Section
        title="Sheet"
        note="Flat white documents on the paper background, with a 4 pixel corner and a hairline border. No shadows: those are kept for overlays like menus."
      >
        <Sheet className="max-w-xl">
          <SheetHeader>
            <SheetTitle>Credit terms</SheetTitle>
            <SheetDescription>
              Valley Retail Mart can buy on credit up to the limit below.
            </SheetDescription>
          </SheetHeader>
          <SheetBody>
            <Alert tone="warning" title="Needs a second approval">
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="size-4" aria-hidden /> Changes above Rs 5,00,000 wait for
                another administrator.
              </span>
            </Alert>
          </SheetBody>
          <SheetFooter className="flex justify-end gap-2">
            <Button variant="ghost">Cancel</Button>
            <Button>Save terms</Button>
          </SheetFooter>
        </Sheet>
      </Section>
    </div>
  );
}
