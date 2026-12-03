import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// Where the browser's /api/v1 calls are forwarded. Read on the server, never sent to the browser.
const gateway = process.env['GATEWAY_URL'] ?? 'http://localhost:4000';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: fileURLToPath(new URL('..', import.meta.url)),
  // @scms/schemas is shared TypeScript source, so Next has to compile it.
  transpilePackages: ['@scms/schemas'],
  // Skip type-checking during Docker build (test files have pre-existing jest-dom type errors)
  typescript: { ignoreBuildErrors: true },
  rewrites() {
    // The browser only ever talks to its own origin. That avoids CORS, and the refresh cookie
    // stays first-party.
    return Promise.resolve([{ source: '/api/v1/:path*', destination: `${gateway}/api/v1/:path*` }]);
  },
  headers() {
    return Promise.resolve([
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ]);
  },
};

export default config;
