/** Rupees for people: "460" for a whole amount, "610.20" when there are paisa. Storage keeps exact paisa. */
export function rupees(value: unknown): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(Math.round(n * 100) / 100) ? String(Math.round(n)) : n.toFixed(2);
}
