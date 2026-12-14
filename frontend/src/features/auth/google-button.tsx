'use client';

import { useEffect, useRef } from 'react';
import { z } from 'zod';
import { publicApi } from '@/lib/api';

interface GoogleId {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

const SCRIPT = 'https://accounts.google.com/gsi/client?hl=en';

/** Google's own sign-in button. Renders nothing when the server has no client ID or Google is unreachable. */
export function GoogleButton({ onCredential, text = 'continue_with', className = '' }: { onCredential: (credential: string) => void; text?: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const handler = useRef(onCredential);
  useEffect(() => { handler.current = onCredential; });

  useEffect(() => {
    let gone = false;
    void publicApi.get('/auth/google', z.object({ clientId: z.string().nullable() })).then(({ clientId }) => {
      if (gone || !clientId) return;
      const draw = () => {
        const google = window.google?.accounts.id;
        if (gone || !google || !box.current) return;
        google.initialize({ client_id: clientId, callback: ({ credential }) => handler.current(credential) });
        const dark = document.documentElement.classList.contains('dark');
        // The box is hidden while empty, so measure its parent. Google allows at most 400px.
        const width = Math.min(400, box.current.parentElement?.clientWidth ?? 320);
        google.renderButton(box.current, { theme: dark ? 'filled_black' : 'outline', size: 'large', width, text, locale: 'en' });
      };
      if (window.google) return draw();
      let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
      if (!script) {
        script = document.head.appendChild(document.createElement('script'));
        script.src = SCRIPT;
      }
      script.addEventListener('load', draw, { once: true });
    }).catch(() => {
      // Email and password still work.
    });
    return () => { gone = true; };
  }, [text]);

  // color-scheme: Google's frame gets a white backdrop when it differs from the page's.
  return <div ref={box} className={`flex flex-col items-center gap-3 [color-scheme:light] empty:hidden ${className}`} />;
}
