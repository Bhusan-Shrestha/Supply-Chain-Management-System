// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request } from 'express';

declare global {
  namespace Express {
    interface Request {
      user: {
        id: string;
        email: string;
        kind: string;
        organizationId: string | null;
        organizationType: string | null;
        permissions: string[];
      };
    }
  }
}

export {};

