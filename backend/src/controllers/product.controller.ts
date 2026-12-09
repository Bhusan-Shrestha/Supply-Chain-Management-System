// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { catalogModel } from '../models/catalog.model.js';
import { z } from 'zod';

const crypto = { randomUUID };

export const productController = {
  async list(req: Request, res: Response) {
    const limit = Math.min(Number(req.query.limit ?? 50), 100);
    const offset = Number(req.query.offset ?? 0);
    const search = req.query.search ?? '';
    const userKind = req.user?.kind ?? 'customer';
    const orgId = req.user?.organizationId ?? null;
    const result = await catalogModel.listProducts(userKind, orgId, String(search), limit, offset);
    res.json(result);
  },

  async getById(req: Request, res: Response) {
    const product = await catalogModel.getProduct(req.params.id as string);
    if (!product) throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    res.json(product);
  },

  async create(req: Request, res: Response) {
    const input = z.object({
      categoryId: z.string().uuid().optional(),
      sku: z.string().min(1).max(50),
      name: z.string().min(1).max(120),
      description: z.string().optional(),
      unit: z.string().min(1).max(30),
      price: z.string().regex(/^\d+(\.\d{1,2})?$/),
      vatApplicable: z.boolean().default(true),
      moq: z.number().int().min(1).default(1),
      active: z.boolean().default(true),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await catalogModel.createProduct(id, orgId, input);
    res.status(201).json(created);
  },

  async update(req: Request, res: Response) {
    const input = z.object({
      categoryId: z.string().uuid().optional(),
      sku: z.string().min(1).max(50).optional(),
      name: z.string().min(1).max(120).optional(),
      description: z.string().optional(),
      unit: z.string().min(1).max(30).optional(),
      price: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
      vatApplicable: z.boolean().optional(),
      moq: z.number().int().min(1).optional(),
      active: z.boolean().optional(),
    }).parse(req.body);
    const orgId = req.user?.organizationId ?? null;
    const updated = await catalogModel.updateProduct(req.params.id as string, orgId, input);
    res.json(updated);
  },

  async remove(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await catalogModel.deleteProduct(req.params.id as string, orgId);
    res.status(204).end();
  },

  async listCategories(_req: Request, res: Response) {
    const categories = await catalogModel.listCategories();
    res.json(categories);
  },

  async createCategory(req: Request, res: Response) {
    const { name, description, active } = z.object({
      name: z.string().min(1).max(80),
      description: z.string().optional(),
      active: z.boolean().default(true),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const created = await catalogModel.createCategory(id, name, description ?? null, active);
    res.status(201).json(created);
  },

  async listBatches(req: Request, res: Response) {
    const user = req.user;
    const batches = await catalogModel.listBatches(user.kind, user.organizationId);
    res.json(batches);
  },

  async createBatch(req: Request, res: Response) {
    const { productId, batchNumber, manufacturingDate, expiryDate, initialQuantity } = z.object({
      productId: z.string().uuid(),
      batchNumber: z.string().min(1).max(50),
      manufacturingDate: z.string().optional(),
      expiryDate: z.string().optional(),
      initialQuantity: z.number().int().min(0),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await catalogModel.createBatch(id, orgId, {
      productId, batchNumber, manufacturingDate, expiryDate, initialQuantity,
    });
    res.status(201).json(created);
  },

  async listPriceTiers(req: Request, res: Response) {
    const user = req.user;
    const tiers = await catalogModel.listPriceTiers(user.kind, user.organizationId);
    res.json(tiers);
  },

  async createPriceTier(req: Request, res: Response) {
    const { productId, minQuantity, unitPrice } = z.object({
      productId: z.string().uuid(),
      minQuantity: z.number().int().min(1),
      unitPrice: z.string().regex(/^\d+\.\d{2}$/),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await catalogModel.createPriceTier(id, orgId, { productId, minQuantity, unitPrice });
    res.status(201).json(created);
  },

  async priceQuote(req: Request, res: Response) {
    const { productId, quantity } = z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive(),
    }).parse(req.body);
    const orgId = req.user?.organizationId ?? null;

    const product = await catalogModel.getProduct(productId);
    if (!product) throw Object.assign(new Error('Product not found'), { statusCode: 404, isOperational: true });
    if (product.organizationId !== orgId && req.user?.kind !== 'platform_admin') {
      throw Object.assign(new Error('Forbidden'), { statusCode: 403, isOperational: true });
    }

    const unitPrice = product.price;
    const qty = Number(quantity);
    const vatRate = '0.13';
    const vatApplicable = product.vatApplicable;

    // Check MOQ
    if (qty < Number(product.moq)) {
      throw Object.assign(new Error(`Minimum order quantity is ${product.moq}`), {
        statusCode: 400, isOperational: true, code: 'below_moq',
      });
    }

    // Find best price tier
    const user = req.user;
    const tiers = await catalogModel.listPriceTiers(user?.kind ?? 'customer', user?.organizationId ?? null);
    const orgTiers = tiers.filter(
      (t: any) => t.productId === productId && t.organizationId === product.organizationId && t.active,
    );
    const applicableTier = orgTiers
      .filter((t: any) => Number(t.minQuantity) <= qty)
      .sort((a: any, b: any) => Number(b.minQuantity) - Number(a.minQuantity))[0] as { id: string; unitPrice: string } | undefined;

    let tierApplied: string | null = null;
    let effectiveUnitPrice = unitPrice;
    if (applicableTier) {
      effectiveUnitPrice = applicableTier.unitPrice;
      tierApplied = applicableTier.id;
    }

    const tierSubtotal = (Number(effectiveUnitPrice) * qty).toFixed(2);
    const tierVatAmount = vatApplicable ? (Number(tierSubtotal) * Number(vatRate)).toFixed(2) : '0.00';
    const tierTotal = (Number(tierSubtotal) + Number(tierVatAmount)).toFixed(2);

    res.json({
      productId,
      sku: product.sku,
      name: product.name,
      unit: product.unit,
      quantity: qty,
      unitPrice: effectiveUnitPrice,
      lineSubtotal: tierSubtotal,
      vatApplicable,
      vatRate,
      vatAmount: tierVatAmount,
      lineTotal: tierTotal,
      moq: Number(product.moq),
      tierApplied,
    });
  },

  async traceBatch(req: Request, res: Response) {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;
    const result = await catalogModel.traceBatch(id, orgId, req.user?.kind ?? 'customer');
    res.json(result);
  },

  /** List product images. */
  async listProductImages(req: Request, res: Response) {
    const { productId } = z.object({ productId: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;
    const images = await catalogModel.listProductImages(productId, orgId);
    res.json(images);
  },

  /** Upload/add a product image (max 2). Accepts objectName from MinIO upload. */
  async createProductImage(req: Request, res: Response) {
    const { productId } = z.object({ productId: z.string().uuid() }).parse(req.params);
    const { objectName, altText, isPrimary } = z.object({
      objectName: z.string().min(1),
      altText: z.string().min(1).max(200).optional(),
      isPrimary: z.boolean().optional(),
    }).parse(req.body);
    const orgId = req.user?.organizationId ?? null;
    const id = crypto.randomUUID();
    const created = await catalogModel.createProductImage(id, productId, orgId, {
      objectName, altText: altText ?? null, isPrimary: isPrimary ?? false,
    });
    res.status(201).json(created);
  },

  /** Delete a product image. */
  async deleteProductImage(req: Request, res: Response) {
    const { imageId } = z.object({ imageId: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;
    const deleted = await catalogModel.deleteProductImage(imageId, orgId);
    res.json(deleted);
  },

  /** Set a product image as primary. */
  async setPrimaryProductImage(req: Request, res: Response) {
    const { imageId } = z.object({ imageId: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;
    const result = await catalogModel.setPrimaryProductImage(imageId, orgId);
    res.json(result);
  },
};
