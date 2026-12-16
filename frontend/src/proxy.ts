import { NextResponse, type NextRequest } from 'next/server';

/**
 * Adds CSP headers to HTML pages. API calls are not listed below: the rewrite in next.config.ts
 * already forwards them, cookies included, and running this first only slowed each one down.
 */
export function proxy(request: NextRequest): NextResponse {
  const requestHeaders = new Headers(request.headers);

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    // Google's sign-in button.
    "connect-src 'self' https://accounts.google.com/gsi/",
    "frame-src https://accounts.google.com/gsi/",
    "img-src 'self' data:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    // eSewa (test and live) is reached by posting a form to it.
    "form-action 'self' https://rc-epay.esewa.com.np https://epay.esewa.com.np",
    "object-src 'none'",
  ].join('; ');

  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
