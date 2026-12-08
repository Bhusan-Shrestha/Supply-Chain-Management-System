'use client';

import { Check, Circle, Eye, EyeOff } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { controlClasses } from './field';

export function PasswordInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  const [visible, setVisible] = useState(false);

  /** Block pasting into the password field so the person must type it manually. */
  function handlePaste(event: React.ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
  }

  /** Also block drag-and-drop pasting. */
  function handleDrop(event: React.DragEvent<HTMLInputElement>) {
    event.preventDefault();
  }

  return (
    <div className="relative">
      <input
        type={visible ? 'text' : 'password'}
        className={cn(controlClasses, 'pr-11', className)}
        autoCapitalize="none"
        spellCheck={false}
        autoComplete="off"
        onPaste={handlePaste}
        onDrop={handleDrop}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-sm text-ink-soft hover:text-ink"
      >
        {visible ? (
          <EyeOff className="size-4" aria-hidden />
        ) : (
          <Eye className="size-4" aria-hidden />
        )}
      </button>
    </div>
  );
}

/** The sign-up password rules, evaluated one by one so people can see what is still missing. */
export function passwordChecks(value: string) {
  return [
    { id: 'length', label: '10 or more characters', met: value.length >= 10 },
    { id: 'lower', label: 'A lower case letter', met: /\p{Ll}/u.test(value) },
    { id: 'upper', label: 'An upper case letter', met: /\p{Lu}/u.test(value) },
    { id: 'digit', label: 'A number', met: /\d/.test(value) },
    { id: 'symbol', label: 'A symbol, such as ! or #', met: /[^\p{L}\d\s]/u.test(value) },
  ];
}

export function PasswordRequirements({ value, className }: { value: string; className?: string }) {
  const checks = passwordChecks(value);
  const missing = checks.filter((c) => !c.met).length;
  return (
    <div className={className}>
      <p className="sr-only" aria-live="polite">
        {missing === 0 ? 'All password rules are met.' : `${missing} password rules still to meet.`}
      </p>
      <ul className="grid gap-1 text-xs sm:grid-cols-2">
        {checks.map((c) => (
          <li
            key={c.id}
            className={cn('flex items-center gap-1.5', c.met ? 'text-ok' : 'text-ink-soft')}
          >
            {c.met ? (
              <Check className="size-3.5" aria-hidden />
            ) : (
              <Circle className="size-3.5" aria-hidden />
            )}
            {c.label}
            <span className="sr-only">{c.met ? ', done' : ', not yet'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
