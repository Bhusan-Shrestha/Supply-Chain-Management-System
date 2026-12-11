import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response } from 'express';
import { productController } from './product.controller.js';
import { catalogModel } from '../models/catalog.model.js';

vi.mock('../models/catalog.model.js', () => ({
  catalogModel: {
    getProduct: vi.fn(),
    listBatches: vi.fn(),
    listPriceTiers: vi.fn(),
  },
}));

const mockGetProduct = vi.mocked(catalogModel.getProduct);
const mockListBatches = vi.mocked(catalogModel.listBatches);
const mockListPriceTiers = vi.mocked(catalogModel.listPriceTiers);

const PRODUCT_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';

function makeReq(overrides: Partial<Request> = {}): Request & { user?: any } {
  return {
    query: {},
    params: {},
    body: {},
    user: { kind: 'org_admin', organizationId: ORG_ID },
    ...overrides,
  } as Request & { user?: any };
}

function makeRes(): Response & { statusCode?: number; body?: any; jsonCalls: any[]; statusCalls: number[] } {
  const res: any = {
    jsonCalls: [],
    statusCalls: [],
  };
  res.status = vi.fn((code: number) => {
    res.statusCalls.push(code);
    return res;
  });
  res.json = vi.fn((body: any) => {
    res.jsonCalls.push(body);
    return res;
  });
  res.statusCode = 200;
  return res;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('productController tenant-scoped catalog reads', () => {
  it('passes the authenticated organization to batch and price-tier queries', async () => {
    mockListBatches.mockResolvedValue([]);
    mockListPriceTiers.mockResolvedValue([]);
    const req = makeReq();
    const res = makeRes();

    await productController.listBatches(req as any, res as any);
    await productController.listPriceTiers(req as any, res as any);

    expect(mockListBatches).toHaveBeenCalledWith('org_admin', ORG_ID);
    expect(mockListPriceTiers).toHaveBeenCalledWith('org_admin', ORG_ID);
  });
});

