import { env } from '@/lib/env';

/**
 * Shown on every page while sign-in is simulated, so nobody mistakes the demo for the real thing.
 * It disappears by itself once NEXT_PUBLIC_MOCK_AUTH is off.
 */
export function DemoBanner() {
  if (!env.mockAuth) return null;
  return (
    <div
      role="note"
      className="bg-signal px-4 py-2 text-center text-sm font-medium text-signal-ink"
    >
      Demo mode: sign-in is simulated and nothing is saved on a server.
    </div>
  );
}
