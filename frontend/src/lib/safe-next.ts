/**
 * Where to go after signing in. Only a path inside this app is accepted, so a crafted
 * /login?next=https://evil.example cannot turn the sign-in page into an open redirect.
 */
export function safeNextPath(value: string | null | undefined, fallback = '/dashboard'): string {
  if (!value || value.length > 200) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback; // eslint-disable-line no-control-regex
  if (/^\/(login|register)(\/|\?|$)/.test(value)) return fallback;
  return value;
}
