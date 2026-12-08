import express from 'express';
import { createServer } from 'node:http';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { pool } from './db/postgres.js';
import { connectMongo } from './db/mongo.js';
import { getRedis } from './db/redis.js';
import { requestLogger, securityHeaders } from './middleware/logging.js';
import { authenticate, notFound, errorHandler } from './middleware/auth.js';
import { ipRestriction } from './middleware/ipRestriction.js';
import { apiVersioning } from './middleware/apiVersion.js';
import { rateLimitLogger, apiRateLimiter, authRateLimiter, registerRateLimiter, exportRateLimiter } from './middleware/rateLimit.js';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import organizationRoutes from './routes/organizations.js';
import productRoutes from './routes/products.js';
import inventoryRoutes from './routes/inventory.js';
import orderRoutes from './routes/orders.js';
import shipmentRoutes from './routes/shipments.js';
import notificationRoutes from './routes/notifications.js';
import dashboardRoutes from './routes/dashboards.js';
import referenceRoutes from './routes/reference.js';
import userRoutes from './routes/users.js';
import groupRoutes from './routes/groups.js';
import discountRoutes from './routes/discounts.js';
import fileRoutes from './routes/files.js';
import creditNoteRoutes from './routes/creditNotes.js';
import returnRoutes from './routes/returns.js';
import claimRoutes from './routes/claims.js';
import tradeRuleRoutes from './routes/tradeRules.js';
import bomRoutes from './routes/boms.js';
import productionRoutes from './routes/production.js';
import approvalRoutes from './routes/approvals.js';
import emailJobRoutes from './routes/emailJobs.js';
import auditRoutes from './routes/audit.js';
// New domain modules (app/modules/ structure per ADR-002)
import healthModuleRouter from './app/modules/health/index.js';
import twoFactorRoutes from './routes/twoFactor.js';

export async function buildApp(): Promise<express.Application> {
  await connectMongo();
  await getRedis();

  const app = express();

  // Trust the reverse proxy (Next.js / nginx / cloud load balancer) so that
  // req.ip reflects the real client IP instead of the proxy's IP. This is
  // required for rate limiting to work per-client instead of per-proxy.
  app.set('trust proxy', true);

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(securityHeaders);
  app.use(requestLogger);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'", config.CORS_ORIGIN ?? 'http://localhost:3000'],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: true,
      crossOriginOpenerPolicy: true,
      crossOriginResourcePolicy: { policy: 'same-origin' },
      dnsPrefetchControl: { allow: false },
      frameguard: { action: 'deny' },
      hidePoweredBy: true,
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      ieNoOpen: true,
      noSniff: true,
      referrerPolicy: { policy: 'no-referrer' },
      xssFilter: true,
    }),
  );
  app.use(
    cors({
      origin: config.CORS_ORIGIN,
      credentials: true,
    }),
  );

  // Health endpoints live at the root path so the Docker / compose healthcheck
  // (/health/ready) and the documented /health/live URLs work without a gateway.
  app.use(healthRoutes);

  // IP restriction check (allowlist/denylist) for all /api/v1 routes
  app.use('/api/v1', ipRestriction);

  // API versioning and deprecation headers
  app.use('/api/v1', apiVersioning);

  app.use('/api/v1', authenticate);

  // General API rate limiting for all authenticated routes
  app.use('/api/v1', rateLimitLogger);
  app.use('/api/v1', apiRateLimiter);

  // Stricter rate limiting for auth endpoints
  app.use('/api/v1/auth', authRateLimiter);

  // Even stricter rate limiting for registration endpoints
  app.use('/api/v1/auth/register', registerRateLimiter);

  // Stricter rate limiting for export endpoints
  app.use('/api/v1/exports', exportRateLimiter);

  // New domain modules (app/modules/ structure per ADR-002) — mounted before flat routes
  // so they take precedence for overlapping paths during migration
  app.use('/api/v1', healthModuleRouter);

  app.use('/api/v1', authRoutes);
  app.use('/api/v1', organizationRoutes);
  app.use('/api/v1', productRoutes);
  app.use('/api/v1', inventoryRoutes);
  app.use('/api/v1', orderRoutes);
  app.use('/api/v1', shipmentRoutes);
  app.use('/api/v1', notificationRoutes);
  app.use('/api/v1', dashboardRoutes);
  app.use('/api/v1', referenceRoutes);
  app.use('/api/v1', userRoutes);
  app.use('/api/v1', groupRoutes);
  app.use('/api/v1', discountRoutes);
  app.use('/api/v1', fileRoutes);
  app.use('/api/v1', creditNoteRoutes);
  app.use('/api/v1', returnRoutes);
  app.use('/api/v1', claimRoutes);
  app.use('/api/v1', tradeRuleRoutes);
  app.use('/api/v1', bomRoutes);
  app.use('/api/v1', productionRoutes);
  app.use('/api/v1', approvalRoutes);
  app.use('/api/v1', emailJobRoutes);
  app.use('/api/v1', auditRoutes);
  app.use('/api/v1', twoFactorRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

export async function startServer() {
  const app = await buildApp();
  const server = createServer(app);

  const port = config.PORT;
  server.listen(port, () => {
    logger.info({ event: 'server.started', port }, `SCMS backend running on port ${port}`);
  });

  process.on('SIGTERM', () => {
    void logger.info({ event: 'server.shutdown' }, 'SIGTERM received');
    void server.close(() => {
      void pool.end();
      process.exit(0);
    });
  });

  return { app, server };
}
