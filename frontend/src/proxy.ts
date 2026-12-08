import { NextResponse, type NextRequest } from 'next/server';

/**
 * Proxy middleware that:
 * 1. Forwards the real client IP (X-Forwarded-For) to the backend on API routes,
 *    so express-rate-limit applies per-client instead of one shared counter
 *    for everyone behind the Next.js proxy.
 * 2. Adds CSP headers to HTML page responses (non-API routes).
 */
export function proxy(request: NextRequest): NextResponse {
  const isApi = request.nextUrl.pathname.startsWith('/api/v1/');
  const requestHeaders = new Headers(request.headers);

  if (isApi) {
    // Forward the real client IP for API routes so the backend's rate limiter
    // applies per-client instead of one shared counter for all proxy users.
    const clientIp = request.ip;
    if (clientIp) {
      requestHeaders.set('x-forwarded-for', clientIp);
    }
    // Forward cookies (e.g. scms_refresh) to the backend so session refresh works.
    const cookieHeader = request.headers.get('cookie');
    if (cookieHeader) {
      requestHeaders.set('cookie', cookieHeader);
    }
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  // Non-API routes: add CSP headers
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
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
    '/api/v1/:path*',
    {
      source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
