const DECIMAL = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Nepali rupees with lakh/crore grouping: 1,00,000.00 */
export function formatNpr(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(n) ? `Rs ${DECIMAL.format(n)}` : '';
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
