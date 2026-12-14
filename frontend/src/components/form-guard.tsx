'use client';

import { useEffect } from 'react';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const MARK = 'data-guard-error';

const isControl = (el: Element): el is Control =>
  el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;

const isEmpty = (el: Control) => {
  if (el instanceof HTMLInputElement && el.type === 'radio') {
    // One choice answers the whole group.
    return !el.form?.querySelector(`input[type="radio"][name="${CSS.escape(el.name)}"]:checked`);
  }
  if (el instanceof HTMLInputElement && el.type === 'checkbox') return !el.checked;
  return el.value.trim() === '';
};

/** The message goes under the whole radio group, or under the box itself. */
const anchorOf = (el: Control) =>
  // Only the box's own wrapper (password, select): a matching ancestor further up would put the message off the form.
  el.closest('[role="radiogroup"]') ?? (el.parentElement?.classList.contains('relative') ? el.parentElement : el);

/** "Name is required", using the words above the box. */
function messageFor(el: Control) {
  const label = el.getAttribute('data-label') ?? el.labels?.[0]?.querySelector('span')?.textContent ?? el.labels?.[0]?.textContent ?? el.getAttribute('aria-label');
  return label ? `${label.replace(/[\s*:?]+$/, '')} is required` : 'This field is required';
}

function clear(el: Control) {
  el.removeAttribute('aria-invalid');
  const next = anchorOf(el).nextElementSibling;
  if (next?.hasAttribute(MARK)) next.remove();
}

function show(el: Control) {
  const anchor = anchorOf(el);
  el.setAttribute('aria-invalid', 'true');
  // The form library may already say what is wrong with this field.
  if (anchor.nextElementSibling?.hasAttribute(MARK) || el.closest('div:has(label)')?.querySelector('[id$="-error"]')) return;
  const message = document.createElement('p');
  message.setAttribute(MARK, '');
  message.setAttribute('role', 'alert');
  message.className = 'mt-1.5 text-xs font-medium text-danger';
  message.textContent = messageFor(el);
  anchor.after(message);
}

/**
 * App-wide required-field check. When a form is submitted with an empty required field, the
 * submit is stopped and a red message appears right under each empty box. The message goes away
 * as soon as the person types or chooses something.
 */
export function FormGuard() {
  useEffect(() => {
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      let first: Control | null = null;
      for (const el of Array.from(form.elements)) {
        if (!isControl(el) || !el.required || el.disabled || el.type === 'hidden') continue;
        if (el.offsetParent === null) continue; // not visible
        clear(el);
        if (isEmpty(el)) {
          show(el);
          first ??= el;
        }
      }
      if (first) {
        event.preventDefault();
        event.stopImmediatePropagation();
        first.focus();
      }
    };
    const onEdit = (event: Event) => {
      if (event.target instanceof Element && isControl(event.target) && !isEmpty(event.target)) clear(event.target);
    };
    // If the form library adds its own message for the same field, keep only that one.
    const onBlur = (event: Event) => {
      const el = event.target;
      if (!(el instanceof Element) || !isControl(el)) return;
      setTimeout(() => {
        const wrapper = el.closest('div:has(label)');
        if (wrapper?.querySelector('[id$="-error"]')) {
          const next = anchorOf(el as Control).nextElementSibling;
          if (next?.hasAttribute(MARK)) next.remove();
        }
      }, 0);
    };
    // Our messages replace the browser's own popups, so turn those off on every form.
    const markForms = () => document.querySelectorAll('form:not([novalidate])').forEach((f) => f.setAttribute('novalidate', ''));
    const observer = new MutationObserver(markForms);
    observer.observe(document.body, { childList: true, subtree: true });
    markForms();

    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('input', onEdit, true);
    document.addEventListener('change', onEdit, true);
    document.addEventListener('focusout', onBlur, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('submit', onSubmit, true);
      document.removeEventListener('input', onEdit, true);
      document.removeEventListener('change', onEdit, true);
      document.removeEventListener('focusout', onBlur, true);
    };
  }, []);
  return null;
}
