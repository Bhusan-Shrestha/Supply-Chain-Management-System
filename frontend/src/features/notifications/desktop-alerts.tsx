'use client';

import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';

const DISMISSED = 'scms.desktop-alerts.dismissed';

/** Asks once, on whatever screen is open: either button is remembered, even if the browser does not save the answer. Browsers only allow the question after a click. */
export function DesktopAlertsPrompt() {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    setAsk('Notification' in window && Notification.permission === 'default' && !localStorage.getItem(DISMISSED));
  }, []);
  if (!ask) return null;
  return (
    <div role="status" className="mb-5 flex flex-wrap items-center gap-3 rounded-sm border border-info bg-info-soft px-4 py-3 text-sm text-ink">
      <Bell className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 basis-56">Get a desktop notification for new orders, messages and requests.</span>
      <Button size="sm" onClick={() => { localStorage.setItem(DISMISSED, '1'); setAsk(false); void Notification.requestPermission(); }}>Turn on notifications</Button>
      <Button size="sm" variant="secondary" onClick={() => { localStorage.setItem(DISMISSED, '1'); setAsk(false); }}>Not now</Button>
    </div>
  );
}
