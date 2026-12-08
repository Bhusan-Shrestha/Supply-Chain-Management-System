'use client';

import { Check, Minus } from 'lucide-react';
import { PERMISSION_CATALOG, type Permission } from '@scms/schemas';
import { PageHeader } from '@/components/shell/page-header';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetBody, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/cn';
import { ORG_TYPE_LABEL, ROLE_LABEL, describePermission } from '@/lib/labels';
import { useUser } from '@/providers/auth';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="min-w-0 break-words text-sm font-medium">{children}</dd>
    </div>
  );
}

export default function AccountPage() {
  const user = useUser();
  const held = new Set<Permission>(user.permissions);
  const modules = Object.entries(PERMISSION_CATALOG);
  const orgUser = user.kind === 'org_admin' || user.kind === 'member';

  return (
    <>
      <PageHeader title="Account" description="Who you are signed in as, and what you can do." />
      <div className="grid items-start gap-6 lg:grid-cols-[2fr_3fr]">
        <Sheet aria-labelledby="profile-title">
          <SheetHeader>
            <SheetTitle id="profile-title">Profile</SheetTitle>
          </SheetHeader>
          <SheetBody>
            <dl className="divide-y divide-rail">
              <Row label="Name">{user.name}</Row>
              <Row label="Email">{user.email}</Row>
              {user.phone && <Row label="Phone">{user.phone}</Row>}
              <Row label="Role">{ROLE_LABEL[user.kind]}</Row>
              {user.organization && (
                <Row label="Organization">
                  <span className="mr-2">{user.organization.name}</span>
                  <Badge>{ORG_TYPE_LABEL[user.organization.type]}</Badge>
                </Row>
              )}
              <Row label="Settings">
                <a
                  href="/settings"
                  className="text-sm text-signal underline underline-offset-4 hover:text-spruce dark:hover:text-signal"
                >
                  Manage password, email, and phone
                </a>
              </Row>
            </dl>
          </SheetBody>
        </Sheet>

        <Sheet aria-labelledby="perm-title">
          <SheetHeader>
            <SheetTitle id="perm-title">What you can do</SheetTitle>
            <SheetDescription>
              {user.kind === 'org_admin'
                ? 'As administrator you hold every organization permission.'
                : user.kind === 'member'
                  ? 'Set by the groups your administrator put you in. Ask them if something is missing.'
                  : user.kind === 'platform_admin'
                    ? 'Platform permissions. They never apply inside an organization.'
                    : 'What a customer account can do.'}
            </SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-6">
            {orgUser ? (
              modules.map(([module, keys]) => (
                <section key={module} aria-label={module}>
                  <h3 className="mb-2 text-sm font-semibold">{module}</h3>
                  <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                    {(keys as readonly Permission[]).map((key) => {
                      const has = held.has(key);
                      return (
                        <li
                          key={key}
                          className={cn(
                            'flex items-center gap-2 text-sm',
                            has ? 'text-ink' : 'text-ink-faint',
                          )}
                        >
                          {has ? (
                            <Check className="size-4 shrink-0 text-ok" aria-hidden />
                          ) : (
                            <Minus className="size-4 shrink-0" aria-hidden />
                          )}
                          <span>
                            {describePermission(key)}
                            <span className="sr-only">{has ? ', allowed' : ', not allowed'}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))
            ) : (
              <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                {user.permissions.map((key) => (
                  <li key={key} className="flex items-center gap-2 text-sm">
                    <Check className="size-4 shrink-0 text-ok" aria-hidden />
                    {describePermission(key)}
                  </li>
                ))}
              </ul>
            )}
          </SheetBody>
        </Sheet>
      </div>
    </>
  );
}
