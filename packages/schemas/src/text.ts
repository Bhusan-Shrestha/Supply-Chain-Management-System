import { z } from 'zod';

// Zero-width and bidi control characters are used to spoof names and hide content.
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
/* eslint-disable no-control-regex -- stripping control characters is the point of this file */
const CONTROL_SINGLE_LINE = /[\u0000-\u001F\u007F]/g;
const CONTROL_MULTI_LINE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
/* eslint-enable no-control-regex */

/** NFC-normalizes, strips control and invisible characters, trims. Single line collapses spaces. */
export function normalizeText(input: string, opts: { multiline?: boolean } = {}): string {
  let t = input.normalize('NFC').replace(INVISIBLE, '');
  if (opts.multiline) {
    t = t.replace(CONTROL_MULTI_LINE, '').replace(/\r\n?/g, '\n');
    return t.trim();
  }
  return t.replace(CONTROL_SINGLE_LINE, ' ').replace(/\s+/g, ' ').trim();
}

/** Single line free text. HTML is not stripped, it is escaped on output by the client. */
export const cleanText = (max: number, min = 1) =>
  z
    .string()
    .max(max * 4) // cheap guard so huge inputs are rejected before normalization
    .transform((s) => normalizeText(s))
    .pipe(z.string().min(min).max(max));

/** Multi line free text such as notes, descriptions and chat messages. */
export const cleanMultiline = (max: number, min = 1) =>
  z
    .string()
    .max(max * 4)
    .transform((s) => normalizeText(s, { multiline: true }))
    .pipe(z.string().min(min).max(max));

/** Escapes LIKE wildcards so user search text matches literally. Pair with ESCAPE '\\'. */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}
