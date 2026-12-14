import type { Request, Response, NextFunction } from 'express';

const API_VERSION = '1.0';

// Every response names the API version; a client asking for another one gets a 400.
export function apiVersioning(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('API-Version', API_VERSION);
  const requested = req.headers['api-version'];
  if (requested && requested !== API_VERSION) {
    const error = new Error(`Unsupported API version: ${String(requested)}`);
    return next(Object.assign(error, { statusCode: 400, isOperational: true, code: 'unsupported_api_version' }));
  }
  next();
}
