'use client';

import { useEffect } from 'react';

/** Copies each table header's text onto the cells below it, so the phone layout can label them. */
export function TableLabeler() {
  useEffect(() => {
    const main = document.getElementById('main');
    if (!main) return;
    let frame = 0;
    const label = () => {
      frame = 0;
      for (const table of main.querySelectorAll('table')) {
        const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent?.trim() ?? '');
        for (const row of table.querySelectorAll('tbody tr')) {
          Array.from(row.children).forEach((cell, i) => {
            if (cell instanceof HTMLElement && cell.dataset.label !== (headers[i] ?? '')) {
              cell.dataset.label = headers[i] ?? '';
            }
          });
        }
      }
    };
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(label);
    });
    observer.observe(main, { childList: true, subtree: true });
    label();
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
