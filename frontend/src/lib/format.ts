const PAISA = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const WHOLE = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** Nepali rupees with lakh/crore grouping. Whole amounts have no decimals: Rs 1,00,000; with paisa: Rs 610.20 */
export function formatNpr(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(n)) return '';
  const cents = Math.round(n * 100);
  return cents % 100 === 0 ? `Rs ${WHOLE.format(cents / 100)}` : `Rs ${PAISA.format(cents / 100)}`;
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  }).format(new Date(iso));
}

/** For date-only values from `<input type="date">` and DATE columns: no time, no timezone shift. */
export function formatDateOnly(value: string): string {
  // API DATE columns can arrive as `YYYY-MM-DD` or as a UTC timestamp. Take the
  // calendar part first so a timezone offset can never move it to the day before.
  const calendar = /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : value;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(calendar)
    ? new Date(`${calendar}T00:00:00`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(date);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", then the date. */
export function timeAgo(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)} d ago`;
  return formatDateOnly(iso.slice(0, 10));
}
