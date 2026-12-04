// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { orderModel } from '../models/order.model.js';
import { pool } from '../db/postgres.js';
import { z } from 'zod';

const crypto = { randomUUID };

type OrganizationRow = { id: string; type: string; status: string };

export const orderController = {
  async list(req: Request, res: Response) {
    const limit = Math.min(Number(req.query.limit ?? 50), 100);
    const offset = Number(req.query.offset ?? 0);
    const status = req.query.status as string | undefined;
    const user = req.user;
    const result = await orderModel.listOrders(
      user.kind ?? 'customer', user.organizationId ?? null, user.id, status, limit, offset,
    );
    res.json(result);
  },

  async getById(req: Request, res: Response) {
    const user = req.user;
    const order = await orderModel.getOrder(
      req.params.id as string, user.kind, user.organizationId ?? null, user.id,
    );
    if (!order) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
    res.json(order);
  },

  async create(req: Request, res: Response) {
    const user = req.user;
    const {
      sellerOrganizationId, buyerOrganizationId, paymentTerm, lines, idempotencyKey,
    } = z.strictObject({
      sellerOrganizationId: z.string().uuid(),
      buyerOrganizationId: z.string().uuid().nullable().optional(),
      paymentTerm: z.enum(['FULL', 'ADVANCE', 'CREDIT']),
      lines: z.array(z.strictObject({
        productId: z.string().uuid(), quantity: z.number().int().min(1).max(1_000_000),
      })).min(1).max(100),
      idempotencyKey: z.string().min(1).max(128),
    }).parse(req.body);

    const existing = await orderModel.findByIdempotencyKey(idempotencyKey);
    if (existing) return res.json(existing);

    const buyerOrgId = user.organizationId ?? null;
    if (buyerOrganizationId && buyerOrganizationId !== buyerOrgId) {
      throw Object.assign(new Error('Buyer organization must match the authenticated user'), {
        statusCode: 403, isOperational: true,
      });
    }
    if (buyerOrgId === sellerOrganizationId) {
      throw Object.assign(new Error('Seller and buyer organizations must be different'), {
        statusCode: 400, isOperational: true,
      });
    }

    const organizations = await pool.query<OrganizationRow>(
      `SELECT id, type, status FROM organizations WHERE id = ANY($1::uuid[])`,
      [buyerOrgId ? [sellerOrganizationId, buyerOrgId] : [sellerOrganizationId]],
    );
    const sellerOrg = organizations.rows.find((organization) => organization.id === sellerOrganizationId);
    const buyerOrg = buyerOrgId
      ? organizations.rows.find((organization) => organization.id === buyerOrgId)
      : null;
    if (!sellerOrg || sellerOrg.status !== 'approved') {
      throw Object.assign(new Error('Seller organization is not approved'), {
        statusCode: 400, isOperational: true, code: 'org_not_approved',
      });
    }
    if (buyerOrgId && (!buyerOrg || buyerOrg.status !== 'approved')) {
      throw Object.assign(new Error('Buyer organization is not approved'), {
        statusCode: 400, isOperational: true, code: 'org_not_approved',
      });
    }
    const sellerOrganizationType = sellerOrg.type;
    const buyerOrganizationType = buyerOrg?.type ?? 'customer';

    await orderModel.validateTrade(sellerOrganizationType, buyerOrganizationType);
    const pricedOrder = await orderModel.priceOrderLines(sellerOrganizationId, lines);

    const id = crypto.randomUUID();
    const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}`;
    const orgId = buyerOrgId ?? sellerOrganizationId;

    await orderModel.createOrder({
      id, orderNumber, orgId, createdBy: user.id,
      sellerOrgId: sellerOrganizationId, sellerOrgType: sellerOrganizationType,
      buyerOrgId, buyerOrgType: buyerOrganizationType,
      paymentTerm, subtotal: pricedOrder.subtotal, vatAmount: pricedOrder.vatAmount,
      total: pricedOrder.total, idempotencyKey,
    });
    await orderModel.createOrderLines(id, pricedOrder.lines);

    // Record initial status history
    await pool.query(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor, actor_id, actor_name, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [randomUUID(), id, null, 'Pending', 'system', user.id, user.email, 'Order created'],
    );

    res.status(201).json({ id, orderNumber, status: 'Pending', total: pricedOrder.total });
  },

  async approve(req: Request, res: Response) {
    const user = req.user;
    await orderModel.transitionStatus(
      req.params.id as string, 'Approved', 'Pending', 'seller', user.id, user.email,
      null, user.organizationId ?? null,
    );
    res.json({ id: req.params.id, status: 'Approved' });
  },

  async reject(req: Request, res: Response) {
    const user = req.user;
    const { reason } = z.object({ reason: z.string().optional() }).parse(req.body);
    const order = await pool.query(`SELECT status FROM orders WHERE id = $1`, [req.params.id]);
    if (order.rows.length === 0) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
    const fromStatus = order.rows[0].status;
    await orderModel.transitionStatus(
      req.params.id as string, 'Rejected', fromStatus, 'seller', user.id, user.email,
      reason ?? null, user.organizationId ?? null,
    );
    res.json({ id: req.params.id, status: 'Rejected' });
  },

  async cancel(req: Request, res: Response) {
    const user = req.user;
    const { reason } = z.object({ reason: z.string().optional() }).parse(req.body);
    const order = await pool.query(`SELECT status FROM orders WHERE id = $1`, [req.params.id]);
    if (order.rows.length === 0) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
    const fromStatus = order.rows[0].status;
    await orderModel.transitionStatus(
      req.params.id as string, 'Cancelled', fromStatus, 'buyer', user.id, user.email,
      reason ?? null, user.organizationId ?? null,
    );
    res.json({ id: req.params.id, status: 'Cancelled' });
  },

  async process(req: Request, res: Response) {
    const user = req.user;
    await orderModel.transitionStatus(
      req.params.id as string, 'Processing', 'Approved', 'seller', user.id, user.email,
      null, user.organizationId ?? null,
    );
    res.json({ id: req.params.id, status: 'Processing' });
  },

  async receive(req: Request, res: Response) {
    const user = req.user;
    await orderModel.transitionStatus(
      req.params.id as string, 'Received', 'Shipped', 'buyer', user.id, user.email,
      null, user.organizationId ?? null,
    );
    res.json({ id: req.params.id, status: 'Received' });
  },

  async complete(req: Request, res: Response) {
    const user = req.user;
    await orderModel.transitionStatus(
      req.params.id as string, 'Completed', 'Received', 'system', user.id, user.email,
      null, user.organizationId ?? null,
    );
    res.json({ id: req.params.id, status: 'Completed' });
  },

  async reopen(req: Request, res: Response) {
    const user = req.user;
    const { reason } = z.object({ reason: z.string().optional() }).parse(req.body);
    await orderModel.reopen(
      req.params.id as string, 'seller', user.id, user.email, reason ?? null, user.organizationId ?? null,
    );
    res.json({ id: req.params.id, status: 'Pending' });
  },

  async getCart(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const cart = await orderModel.getCart(orgId);
    res.json(cart);
  },

  async createCart(req: Request, res: Response) {
    const { lines } = z.object({
      lines: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().int().positive() })).min(1),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await orderModel.createCart(id, orgId, lines);
    res.status(201).json(created);
  },

  async addCartLine(req: Request, res: Response) {
    const { cartId, productId, quantity } = z.object({
      cartId: z.string().uuid(), productId: z.string().uuid(), quantity: z.number().int().positive(),
    }).parse(req.body);
    const updated = await orderModel.updateCartLine(cartId, productId, quantity);
    res.json(updated);
  },

  async removeCartLine(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await orderModel.removeCartLine(orgId, req.params.productId as string);
    res.status(204).end();
  },

  async clearCart(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await orderModel.clearCart(orgId);
    res.status(204).end();
  },

  async listBySeller(req: Request, res: Response) {
    const limit = Math.min(Number(req.query.limit ?? 50), 100);
    const offset = Number(req.query.offset ?? 0);
    const user = req.user;
    const result = await orderModel.listOrdersBySeller(
      user.organizationId ?? null, user.kind === 'platform_admin', limit, offset,
    );
    res.json(result);
  },

  async listByBuyer(req: Request, res: Response) {
    const limit = Math.min(Number(req.query.limit ?? 50), 100);
    const offset = Number(req.query.offset ?? 0);
    const user = req.user;
    const result = await orderModel.listOrdersByBuyer(
      user.organizationId ?? null, user.id, user.kind === 'platform_admin', limit, offset,
    );
    res.json(result);
  },

  async createClaim(req: Request, res: Response) {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
    const { reason, amount } = z.object({
      reason: z.string().min(2).max(1000),
      amount: z.string().regex(/^\d+\.\d{2}$/).optional(),
    }).parse(req.body);
    const user = req.user;
    const orgId = user.organizationId ?? null;
    const claim = await orderModel.createClaim(orderId, orgId, user.id, reason, amount);
    res.status(201).json(claim);
  },

  async listClaims(req: Request, res: Response) {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
    const claims = await orderModel.listClaimsByOrder(orderId);
    res.json(claims);
  },

  async createReturnFromOrder(req: Request, res: Response) {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
    const { reason } = z.object({ reason: z.string().min(2).max(1000) }).parse(req.body);
    const user = req.user;
    const orgId = user.organizationId ?? null;
    const ret = await orderModel.createReturn(orderId, orgId, reason);
    res.status(201).json(ret);
  },

  async createCreditNoteFromOrder(req: Request, res: Response) {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
    const { amount, reason } = z.object({
      amount: z.string().regex(/^\d+\.\d{2}$/),
      reason: z.string().min(2).max(1000),
    }).parse(req.body);
    const user = req.user;
    const orgId = user.organizationId ?? null;
    const cn = await orderModel.createCreditNote(orderId, orgId, amount, reason);
    res.status(201).json(cn);
  },

  async listCreditNotesByOrder(req: Request, res: Response) {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
    const notes = await orderModel.listCreditNotesByOrder(orderId);
    res.json(notes);
  },

  async recordPayment(req: Request, res: Response) {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
    const { amount, paymentMethod } = z.object({
      amount: z.string().regex(/^\d+\.\d{2}$/),
      paymentMethod: z.enum(['FULL', 'ADVANCE', 'CREDIT', 'CASH', 'QR']),
    }).parse(req.body);
    const user = req.user;
    const payment = await orderModel.createPayment(orderId, user.organizationId ?? null, amount, paymentMethod);
    res.status(201).json(payment);
  },

  async listPayments(req: Request, res: Response) {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.params);
    const user = req.user;
    const payments = await orderModel.listPaymentsByOrder(
      orderId,
      user.organizationId ?? null,
      user.id,
      user.kind === 'platform_admin',
    );
    res.json(payments);
  },

  async verifyPayment(req: Request, res: Response) {
    const { orderId, paymentId } = z.object({ orderId: z.string().uuid(), paymentId: z.string().uuid() }).parse(req.params);
    const user = req.user;
    const payment = await orderModel.verifyPayment(
      paymentId, orderId, user.organizationId ?? null, user.kind === 'platform_admin',
    );
    res.json(payment);
  },
};


