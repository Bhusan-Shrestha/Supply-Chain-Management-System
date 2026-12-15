import 'dotenv/config';
import express from 'express';
import { createServer } from 'node:http';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { pool } from './db/postgres.js';
import { connectMongo } from './db/mongo.js';
import { requestLogger, securityHeaders } from './middleware/logging.js';
import { authenticate, notFound, errorHandler } from './middleware/auth.js';

import { apiVersioning } from './middleware/apiVersion.js';
import { apiRateLimiter, rateLimitLogger } from './middleware/rateLimit.js';
import { csrfProtection } from './middleware/csrf.js';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import organizationRoutes from './routes/organizations.js';
import productRoutes from './routes/products.js';
import inventoryRoutes from './routes/inventory.js';
import orderRoutes from './routes/orders.js';
import paymentRoutes from './routes/payments.js';
import assistantRoutes from './routes/assistant.js';
import shipmentRoutes from './routes/shipments.js';
import notificationRoutes from './routes/notifications.js';
import dashboardRoutes from './routes/dashboards.js';
import referenceRoutes from './routes/reference.js';
import returnRoutes from './routes/returns.js';
import claimRoutes from './routes/claims.js';
import tradeRuleRoutes from './routes/tradeRules.js';
import bomRoutes from './routes/boms.js';
import productionRoutes from './routes/production.js';
import settingsRoutes from './routes/settings.js';
import fileRoutes from './routes/files.js';
import chatRoutes from './routes/chat.js';
import liveRoutes from './routes/live.js';
import { trackChanges } from './services/live.service.js';

export async function buildApp(): Promise<express.Application> {
  await connectMongo();

  const app = express();

  // Trust the reverse proxy (Next.js / nginx / cloud load balancer) so that
  // req.ip reflects the real client IP instead of the proxy's IP. This is
  // required for rate limiting to work per-client instead of per-proxy.
  app.set('trust proxy', config.TRUST_PROXY);

  app.use(express.json({ limit: '1mb' }));
  app.use(compression());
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
  // (/health/ready) works without a gateway.
  app.use(healthRoutes);
  // Which commit is serving (Render sets the variable). scripts/deploy.sh waits for it.
  app.get('/api/v1/version', (_req, res) => { res.json({ commit: config.RENDER_GIT_COMMIT ?? null }); });

  // API versioning and deprecation headers
  app.use('/api/v1', apiVersioning);

  app.use('/api/v1', authenticate);

  // Rate limiting (real throttling, not just logging)
  app.use('/api/v1', apiRateLimiter);
  // Rate limit logging only (for observability)
  app.use('/api/v1', rateLimitLogger);

  // CSRF protection (double-submit cookie) for state-changing requests
  app.use('/api/v1', csrfProtection);
  app.use('/api/v1', trackChanges);


  // Settings is mounted before authRoutes: both used to define GET /me and the
  // limited auth handler shadowed the full profile (name, email, phone).
  app.use('/api/v1', settingsRoutes);
  app.use('/api/v1', authRoutes);
  app.use('/api/v1', organizationRoutes);
  app.use('/api/v1', productRoutes);
  app.use('/api/v1', inventoryRoutes);
  app.use('/api/v1', orderRoutes);
  app.use('/api/v1', paymentRoutes);
  app.use('/api/v1', assistantRoutes);
  app.use('/api/v1', shipmentRoutes);
  app.use('/api/v1', notificationRoutes);
  app.use('/api/v1', dashboardRoutes);
  app.use('/api/v1', referenceRoutes);
  app.use('/api/v1', returnRoutes);
  app.use('/api/v1', claimRoutes);
  app.use('/api/v1', tradeRuleRoutes);
  app.use('/api/v1', bomRoutes);
  app.use('/api/v1', productionRoutes);
  app.use('/api/v1', fileRoutes);
  app.use('/api/v1', chatRoutes);
  app.use('/api/v1', liveRoutes);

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
