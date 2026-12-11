import type { Router } from 'express';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An id in the URL that is not a UUID can never exist: answer 404 instead of letting the database fail with a 500. */
export function requireUuidParams(router: Router, ...names: string[]): void {
  for (const name of names) {
    router.param(name, (req, _res, next, value: string) => {
      if (UUID.test(value)) return next();
      next(Object.assign(new Error(`Not found: ${req.method} ${req.originalUrl}`), { statusCode: 404, isOperational: true, code: 'not_found' }));
    });
  }
}
