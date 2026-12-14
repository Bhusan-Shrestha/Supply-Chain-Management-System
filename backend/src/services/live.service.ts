import type { NextFunction, Request, Response } from 'express';

// shortcut: kept in memory, so it covers one API instance and changes made through the API only.
// Use PostgreSQL LISTEN/NOTIFY if the API is ever run on more than one instance.
const boot = Date.now().toString(36);
let changes = 0;

/** Counts successful writes, so open screens know when to reload. */
export function trackChanges(req: Request, res: Response, next: NextFunction) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !/\/(login|refresh|logout)$/.test(req.path)) {
    res.on('finish', () => {
      if (res.statusCode < 400) changes += 1;
    });
  }
  next();
}

export const dataVersion = () => `${boot}.${changes}`;
