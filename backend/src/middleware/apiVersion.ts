// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response, NextFunction } from 'express';

/**
 * API versioning middleware.
 *
 * Sets response headers for API versioning and deprecation:
 *   API-Version: 1.0
 *   Deprecation: <date> (if the route is deprecated)
 *   Sunset: <date> (if the route is deprecated, when it will be removed)
 *
 * Deprecated routes are registered via registerDeprecatedRoute(). Clients calling
 * a deprecated route receive Deprecation and Sunset headers so they can migrate.
 *
 * Version support:
 *   - Clients can request a specific version via the `API-Version` request header.
 *   - Unsupported versions return 400 with a problem-details response.
 */

export const API_VERSION = '1.0';
export const SUPPORTED_VERSIONS = ['1.0'];

/**
 * Register a route path as deprecated.
 * @param path - The route path (e.g. '/api/v1/old-endpoint')
 * @param deprecationDate - ISO date string when the route was deprecated
 * @param sunsetDate - ISO date string when the route will be removed
 */
const deprecatedRoutes = new Map<
  string,
  { deprecationDate: string; sunsetDate: string }
>();

export function registerDeprecatedRoute(
  path: string,
  deprecationDate: string,
  sunsetDate: string,
): void {
  deprecatedRoutes.set(path, { deprecationDate, sunsetDate });
}

/**
 * Middleware: enforce API versioning and add deprecation headers.
 */
export function apiVersioning(req: Request, res: Response, next: NextFunction): void {
  // Always return the current API version
  res.setHeader('API-Version', API_VERSION);

  // Check client-requested version
  const clientVersion = req.headers['api-version'] as string | undefined;
  if (clientVersion && !SUPPORTED_VERSIONS.includes(clientVersion)) {
    const err: any = new Error(`Unsupported API version: ${clientVersion}`);
    err.statusCode = 400;
    err.isOperational = true;
    err.code = 'unsupported_api_version';
    return next(err);
  }

  // Check if this route is deprecated
  const routePath = req.path;
  const deprecated = deprecatedRoutes.get(routePath);
  if (deprecated) {
    res.setHeader('Deprecation', deprecated.deprecationDate);
    res.setHeader('Sunset', deprecated.sunsetDate);
  }

  next();
}

export { deprecatedRoutes };

