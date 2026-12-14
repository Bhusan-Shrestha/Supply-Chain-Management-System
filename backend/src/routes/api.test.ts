import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express, { type Request, type Response, type NextFunction } from 'express';

// Use vi.hoisted so mock objects exist before vi.mock factories are hoisted.
const mockAuthController = vi.hoisted(() => ({
  login: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
  me: vi.fn(),
  registerOrganization: vi.fn(),
  googleConfig: vi.fn(),
  googleSignIn: vi.fn(),
}));
const mockPasswordController = vi.hoisted(() => ({
  verifyEmail: vi.fn(),
  requestVerifyEmail: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
  checkResetToken: vi.fn(),
}));
const mockProductController = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  getById: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  listItemTypes: vi.fn(),
  createItemType: vi.fn(),
  removeItemType: vi.fn(),
  updateCategory: vi.fn(),
  removeCategory: vi.fn(),
  updatePriceTier: vi.fn(),
  removePriceTier: vi.fn(),
  updateBatch: vi.fn(),
  removeBatch: vi.fn(),
  listCategories: vi.fn(),
  createCategory: vi.fn(),
  listBatches: vi.fn(),
  createBatch: vi.fn(),
  listPriceTiers: vi.fn(),
  createPriceTier: vi.fn(),
  listUnitConversions: vi.fn(),
  createUnitConversion: vi.fn(),
  priceQuote: vi.fn(),
  traceBatch: vi.fn(),
  listProductImages: vi.fn(),
  createProductImage: vi.fn(),
  deleteProductImage: vi.fn(),
  setPrimaryProductImage: vi.fn(),
}));
const mockTradeRuleController = vi.hoisted(() => ({
  list: vi.fn(),
  check: vi.fn(),
}));
const mockAuthState = vi.hoisted(() => ({ permissions: [] as string[] }));

vi.mock('../controllers/auth.controller.js', () => ({
  authController: mockAuthController,
}));
vi.mock('../controllers/password.controller.js', () => ({
  passwordController: mockPasswordController,
}));
vi.mock('../controllers/product.controller.js', () => ({
  productController: mockProductController,
}));
vi.mock('../controllers/tradeRule.controller.js', () => ({
  tradeRuleController: mockTradeRuleController,
}));

// Mock the authenticate middleware to inject a fake user
vi.mock('../middleware/auth.js', () => ({
  authenticate: vi.fn((req: Request, _res: Response, next: NextFunction) => {
    (req as any).user = {
      id: 'user-1',
      email: 'admin@example.com',
      kind: 'org_admin',
      organizationId: 'org-1',
      organizationType: 'retailer',
      permissions: [...mockAuthState.permissions],
    };
    next();
  }),
  requireAuth: vi.fn((req: Request, _res: Response, next: NextFunction) => {
    if (!(req as any).user) {
      return next(Object.assign(new Error('Auth required'), { statusCode: 401 }));
    }
    next();
  }),
  requirePermission: (...perms: string[]) => (req: Request, _res: Response, next: NextFunction) => {
    const user = (req as any).user;
    if (!user) return next(Object.assign(new Error('Auth required'), { statusCode: 401 }));
    const has = perms.some((p) => (user.permissions ?? []).includes(p));
    if (!has) return next(Object.assign(new Error('Forbidden'), { statusCode: 403 }));
    next();
  },
}));

import authRoutes from './auth.js';
import productRoutes from './products.js';
import referenceRoutes from './reference.js';
import tradeRuleRoutes from './tradeRules.js';

function makeApp(...routers: any[]) {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  for (const router of routers) {
    app.use('/api/v1', router);
  }
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.statusCode ?? 500;
    res.status(status).json({
      success: false,
      code: err.code ?? 'internal_error',
      title: err.message ?? 'Internal Server Error',
    });
  });
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAuthState.permissions = [
    'product.view',
    'product.create',
    'order.view',
    'platform.organization.review',
  ];
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('API — Auth routes', () => {
  it('POST /api/v1/auth/login — returns access token', async () => {
    mockAuthController.login.mockImplementation((_req: Request, res: Response) => {
      res.json({ accessToken: 'token-123', user: { id: 'user-1' } });
    });

    const app = makeApp(authRoutes);
    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@example.com',
      password: 'secret123',
    });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBe('token-123');
    expect(mockAuthController.login).toHaveBeenCalledTimes(1);
  });

  it('POST /api/v1/auth/verify-email — verifies with token', async () => {
    mockPasswordController.verifyEmail.mockImplementation((_req: Request, res: Response) => {
      res.json({ message: 'Email verified successfully.' });
    });

    const app = makeApp(authRoutes);
    const res = await request(app).post('/api/v1/auth/verify-email').send({
      token: 'abc123',
    });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Email verified successfully.');
  });

  it('POST /api/v1/auth/forgot-password — sends reset link', async () => {
    mockPasswordController.forgotPassword.mockImplementation((_req: Request, res: Response) => {
      res.json({ message: 'Password reset link sent.' });
    });

    const app = makeApp(authRoutes);
    const res = await request(app).post('/api/v1/auth/forgot-password').send({
      email: 'admin@example.com',
    });

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Password reset link sent.');
  });
});

describe('API — Product routes', () => {
  it.each(['/batches', '/price-tiers'])('GET /api/v1%s — requires product.view', async (path) => {
    mockAuthState.permissions = [];

    const app = makeApp(productRoutes);
    const res = await request(app).get(`/api/v1${path}`);

    expect(res.status).toBe(403);
  });

  it('GET /api/v1/products — lists products', async () => {
    mockProductController.list.mockImplementation((_req: Request, res: Response) => {
      res.json({
        data: [{ id: 'p1', sku: 'SKU-001', name: 'Widget', price: '10.00' }],
        meta: { total: 1, page: 1, limit: 50 },
      });
    });

    const app = makeApp(productRoutes);
    const res = await request(app).get('/api/v1/products');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].sku).toBe('SKU-001');
  });

  it('POST /api/v1/products — requires product.create permission', async () => {
    mockProductController.create.mockImplementation((_req: Request, res: Response) => {
      res.status(201).json({ id: 'p-new', sku: 'SKU-NEW' });
    });

    const app = makeApp(productRoutes);
    const res = await request(app).post('/api/v1/products').send({
      sku: 'SKU-NEW',
      name: 'New Product',
      price: '10.00',
    });

    expect(res.status).toBe(201);
    expect(res.body.sku).toBe('SKU-NEW');
  });

  it('GET /api/v1/products/:id — returns single product', async () => {
    mockProductController.getById.mockImplementation((_req: Request, res: Response) => {
      res.json({ id: 'p1', sku: 'SKU-001', name: 'Widget' });
    });

    const app = makeApp(productRoutes);
    const res = await request(app).get('/api/v1/products/11111111-1111-4111-8111-111111111111');

    expect(res.status).toBe(200);
    expect(res.body.id).toBe('p1');
  });

  it('POST /api/v1/auth/login — controller error propagates as 500', async () => {
    mockAuthController.login.mockImplementation((_req: Request, _res: Response) => {
      throw Object.assign(new Error('DB connection failed'), { statusCode: 500 });
    });

    const app = makeApp(authRoutes);
    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@example.com',
      password: 'secret123',
    });

    expect(res.status).toBe(500);
    expect(res.body.code).toBe('internal_error');
  });
});

describe('API — Dedicated route precedence', () => {
describe('API — error handling', () => {
  it('returns 404 for unknown routes', async () => {
    const app = makeApp(authRoutes);
    const res = await request(app).get('/api/v1/nonexistent');

    expect(res.status).toBe(404);
  });
});
});

describe('API — ids in the URL', () => {
  it('answers 404, not a server error, when the id is not a UUID', async () => {
    const app = makeApp(productRoutes);
    const res = await request(app).get('/api/v1/products/not-an-id');
    expect(res.status).toBe(404);
  });
});
