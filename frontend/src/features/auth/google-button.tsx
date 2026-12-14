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

const SCRIPT = 'https://accounts.google.com/gsi/client';

/** Google's own sign-in button. Renders nothing when the server has no client ID or Google is unreachable. */
export function GoogleButton({ onCredential, text = 'continue_with' }: { onCredential: (credential: string) => void; text?: string }) {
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
        google.renderButton(box.current, { theme: 'outline', size: 'large', width: 320, text });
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

  return <div ref={box} className="flex justify-center empty:hidden" />;
}
