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

describe('productController.priceQuote', () => {
  it('returns basic quote using unit price when no applicable tier', async () => {
    mockGetProduct.mockResolvedValue({
      id: PRODUCT_ID, sku: 'SKU-001', name: 'Widget', unit: 'piece',
      price: '10.00', vatApplicable: true, moq: 1, organizationId: ORG_ID,
    });
    mockListPriceTiers.mockResolvedValue([]);

    const req = makeReq({ body: { productId: PRODUCT_ID, quantity: 5 } });
    const res = makeRes();

    await productController.priceQuote(req as any, res as any);

    expect(mockGetProduct).toHaveBeenCalledWith(PRODUCT_ID);
    expect(res.jsonCalls[0]).toMatchObject({
      productId: PRODUCT_ID,
      sku: 'SKU-001',
      name: 'Widget',
      unit: 'piece',
      quantity: 5,
      unitPrice: '10.00',
      lineSubtotal: '50.00',
      vatApplicable: true,
      vatRate: '0.13',
      vatAmount: '6.50',
      lineTotal: '56.50',
      moq: 1,
      tierApplied: null,
    });
  });

  it('applies best matching price tier when quantity qualifies', async () => {
    mockGetProduct.mockResolvedValue({
      id: PRODUCT_ID, sku: 'SKU-001', name: 'Widget', unit: 'piece',
      price: '10.00', vatApplicable: true, moq: 1, organizationId: ORG_ID,
    });
    mockListPriceTiers.mockResolvedValue([
      { id: 'tier-1', productId: PRODUCT_ID, organizationId: ORG_ID, minQuantity: 1, unitPrice: '10.00', active: true },
      { id: 'tier-2', productId: PRODUCT_ID, organizationId: ORG_ID, minQuantity: 10, unitPrice: '8.00', active: true },
      { id: 'tier-3', productId: '33333333-3333-4333-8333-333333333333', organizationId: ORG_ID, minQuantity: 5, unitPrice: '5.00', active: true },
      { id: 'tier-4', productId: PRODUCT_ID, organizationId: ORG_ID, minQuantity: 20, unitPrice: '6.00', active: false },
    ]);

    const req = makeReq({ body: { productId: PRODUCT_ID, quantity: 15 } });
    const res = makeRes();

    await productController.priceQuote(req as any, res as any);

    // Should pick tier-2 (minQuantity 10 <= 15, highest applicable minQuantity)
    expect(res.jsonCalls[0].unitPrice).toBe('8.00');
    expect(res.jsonCalls[0].lineSubtotal).toBe('120.00');
    expect(res.jsonCalls[0].vatAmount).toBe('15.60');
    expect(res.jsonCalls[0].lineTotal).toBe('135.60');
    expect(res.jsonCalls[0].tierApplied).toBe('tier-2');
  });

  it('throws 400 when quantity is below MOQ', async () => {
    mockGetProduct.mockResolvedValue({
      id: PRODUCT_ID, sku: 'SKU-001', name: 'Widget', unit: 'piece',
      price: '10.00', vatApplicable: true, moq: 10, organizationId: ORG_ID,
    });
    mockListPriceTiers.mockResolvedValue([]);

    const req = makeReq({ body: { productId: PRODUCT_ID, quantity: 3 } });
    const res = makeRes();

    await expect(productController.priceQuote(req as any, res as any)).rejects.toMatchObject({
      statusCode: 400,
      code: 'below_moq',
      message: expect.stringContaining('Minimum order quantity is 10'),
    });
  });

  it('throws 404 when product not found', async () => {
    mockGetProduct.mockResolvedValue(null);
    mockListPriceTiers.mockResolvedValue([]);

    const req = makeReq({ body: { productId: PRODUCT_ID, quantity: 1 } });
    const res = makeRes();

    await expect(productController.priceQuote(req as any, res as any)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('throws 403 when org mismatch and user is not platform_admin', async () => {
    mockGetProduct.mockResolvedValue({
      id: PRODUCT_ID, sku: 'SKU-001', name: 'Widget', unit: 'piece',
      price: '10.00', vatApplicable: false, moq: 1, organizationId: 'other-org-id',
    });
    mockListPriceTiers.mockResolvedValue([]);

    const req = makeReq({
      body: { productId: PRODUCT_ID, quantity: 1 },
      user: { kind: 'org_admin', organizationId: ORG_ID },
    });
    const res = makeRes();

    await expect(productController.priceQuote(req as any, res as any)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('allows platform_admin to quote any org product', async () => {
    mockGetProduct.mockResolvedValue({
      id: PRODUCT_ID, sku: 'SKU-001', name: 'Widget', unit: 'piece',
      price: '10.00', vatApplicable: false, moq: 1, organizationId: 'other-org-id',
    });
    mockListPriceTiers.mockResolvedValue([]);

    const req = makeReq({
      body: { productId: PRODUCT_ID, quantity: 1 },
      user: { kind: 'platform_admin', organizationId: null },
    });
    const res = makeRes();

    await productController.priceQuote(req as any, res as any);

    expect(res.jsonCalls[0].unitPrice).toBe('10.00');
    expect(res.jsonCalls[0].vatAmount).toBe('0.00');
  });

  it('skips VAT when vatApplicable is false', async () => {
    mockGetProduct.mockResolvedValue({
      id: PRODUCT_ID, sku: 'SKU-001', name: 'Widget', unit: 'piece',
      price: '10.00', vatApplicable: false, moq: 1, organizationId: ORG_ID,
    });
    mockListPriceTiers.mockResolvedValue([]);

    const req = makeReq({ body: { productId: PRODUCT_ID, quantity: 5 } });
    const res = makeRes();

    await productController.priceQuote(req as any, res as any);

    expect(res.jsonCalls[0].vatAmount).toBe('0.00');
    expect(res.jsonCalls[0].lineTotal).toBe('50.00');
  });
});
