// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { claimModel } from '../models/claim.model.js';
import { orderModel } from '../models/order.model.js';
import { pool } from '../db/postgres.js';
import { z } from 'zod';
import { parsePagination } from '../utils/pagination.js';
import { notifyOrg } from '../services/notify.service.js';
import { rupees } from '../utils/money.js';
import { creditModel } from '../models/payment.model.js';

const crypto = { randomUUID };

type OrganizationRow = { id: string; name: string; type: string; verified: boolean };

export const orderController = {
  async list(req: Request, res: Response) {
    const { limit, offset } = parsePagination(req.query);
    const status = req.query.status as string | undefined;
    const user = req.user;
    const result = await orderModel.listOrders(
      user.kind, user.organizationId ?? null, user.id, status, limit, offset,
    );
    res.json(result);
  },

  async getById(req: Request, res: Response) {
    const user = req.user;
    const order = await orderModel.getOrder(
      req.params.id as string, user.organizationId ?? null, user.id,
    );
    if (!order) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
    res.json(order);
  },

  async getTracking(req: Request, res: Response) {
    const user = req.user;
    const tracking = await orderModel.getTracking(
      req.params.id as string, user.kind, user.organizationId ?? null, user.id,
    );
    if (!tracking) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
    res.json(tracking);
  },

  async create(req: Request, res: Response) {
    const user = req.user;
    const {
      sellerOrganizationId, buyerOrganizationId, lines, idempotencyKey, deliveryAddressId,
      paymentMethod, advanceChannel,
    } = z.strictObject({
      // online = all through Khalti; credit = half now (Khalti or cash on delivery), half later; cod = all in cash.
      paymentMethod: z.enum(['online', 'credit', 'cod']).default('cod'),
      advanceChannel: z.enum(['khalti', 'cash']).default('khalti'),
      sellerOrganizationId: z.string().uuid(),
      buyerOrganizationId: z.string().uuid().nullable().optional(),
      deliveryAddressId: z.string().uuid().optional(),
      lines: z.array(z.strictObject({
        productId: z.string().uuid(), quantity: z.number().int().min(1).max(1_000_000),
      })).min(1).max(100).refine(
        (items) => new Set(items.map((item) => item.productId)).size === items.length,
        'Each product can appear only once',
      ),
      idempotencyKey: z.string().min(1).max(128),
    }).parse(req.body);

    const existing = await orderModel.findByIdempotencyKey(idempotencyKey, user.id);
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
      `SELECT id, name, type, verified FROM organizations WHERE id = ANY($1::uuid[])`,
      [buyerOrgId ? [sellerOrganizationId, buyerOrgId] : [sellerOrganizationId]],
    );
    const sellerOrg = organizations.rows.find((organization) => organization.id === sellerOrganizationId);
    const buyerOrg = buyerOrgId
      ? organizations.rows.find((organization) => organization.id === buyerOrgId)
      : null;
    if (!sellerOrg || !sellerOrg.verified) {
      throw Object.assign(new Error('Seller organization is not verified'), {
        statusCode: 400, isOperational: true, code: 'org_not_verified',
      });
    }
    if (buyerOrgId && (!buyerOrg || !buyerOrg.verified)) {
      throw Object.assign(new Error('Buyer organization is not verified'), {
        statusCode: 400, isOperational: true, code: 'org_not_verified',
      });
    }
    const sellerOrganizationType = sellerOrg.type;
    const buyerOrganizationType = buyerOrg?.type ?? 'retailer';

    await orderModel.validateTrade(sellerOrganizationType, buyerOrganizationType);
    const pricedOrder = await orderModel.priceOrderLines(sellerOrganizationId, lines);

    const deliveryAddress = buyerOrgId
      ? await orderModel.deliveryAddress(buyerOrgId, deliveryAddressId)
      : null;
    if (buyerOrgId && !deliveryAddress) {
      throw Object.assign(new Error('Add a delivery address before placing an order'), {
        statusCode: 400, isOperational: true, code: 'address_required',
      });
    }

    if (paymentMethod !== 'cod' && !buyerOrgId) {
      throw Object.assign(new Error('Only a buyer organization can pay online or on credit'), { statusCode: 400, isOperational: true });
    }
    let creditDueDays: number | null = null;
    if (paymentMethod === 'credit') {
      const offer = await creditModel.offer(sellerOrganizationId);
      if (!offer) {
        throw Object.assign(new Error('This supplier does not give credit'), { statusCode: 409, isOperational: true, code: 'no_credit_terms' });
      }
      creditDueDays = offer.dueDays;
    }
    const paymentStatus = paymentMethod === 'online' || (paymentMethod === 'credit' && advanceChannel === 'khalti')
      ? 'awaiting' : 'unpaid';

    const id = crypto.randomUUID();
    const orderNumber = await orderModel.nextOrderNumber();
    const orgId = buyerOrgId ?? sellerOrganizationId;

    try {
      await orderModel.createOrderWithStock(
      {
        id, orderNumber, orgId, createdBy: user.id,
        sellerOrgId: sellerOrganizationId, sellerOrgType: sellerOrganizationType,
        buyerOrgId, buyerOrgType: buyerOrganizationType,
        subtotal: pricedOrder.subtotal, vatAmount: pricedOrder.vatAmount,
        total: pricedOrder.total, idempotencyKey, deliveryAddress,
        paymentMethod, paymentStatus, creditDueDays,
      },
      pricedOrder.lines,
      { actorId: user.id, actorName: user.email },
      );
    } catch (err) {
      // Two requests with the same idempotency key raced: return the order the first one made.
      if ((err as { code?: string }).code === '23505') {
        const winner = await orderModel.findByIdempotencyKey(idempotencyKey, user.id);
        if (winner) return res.json(winner);
        throw Object.assign(new Error('This idempotency key is already used by someone else. Use a new key.'), {
          statusCode: 409, isOperational: true, code: 'idempotency_key_in_use',
        });
      }
      throw err;
    }

    // The seller is told at once, so they can look at it, accept or reject it, and start the supply chain.
    // An order waiting for its first payment stays hidden; the seller is told when the payment lands.
    if (paymentStatus !== 'awaiting') {
      await notifyOrg(sellerOrganizationId, {
        title: `New order ${orderNumber}`,
        message: `${buyerOrg?.name ?? 'A buyer'} ordered ${pricedOrder.lines.length} product${pricedOrder.lines.length === 1 ? '' : 's'} worth Rs ${rupees(pricedOrder.total)}. Review it and accept or reject.`,
        link: `/orders/${id}`,
      });
    }

    res.status(201).json({ id, orderNumber, status: 'Pending', total: pricedOrder.total, paymentMethod, paymentStatus });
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

  /** Ship an order (Processing → Shipped). */
  async ship(req: Request, res: Response) {
    const user = req.user;
    await orderModel.transitionStatus(
      req.params.id as string, 'Shipped', 'Processing', 'seller', user.id, user.email,
      null, user.organizationId ?? null,
    );
    res.json({ id: req.params.id, status: 'Shipped' });
  },

  async receive(req: Request, res: Response) {
    const user = req.user;
    const { receivedQuantities, discrepancyReason } = z.object({
      receivedQuantities: z.array(z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(0),
      })).optional(),
      discrepancyReason: z.string().max(500).optional(),
    }).parse(req.body);
    const result = await orderModel.transitionStatus(
      req.params.id as string, 'Received', 'Shipped', 'buyer', user.id, user.email,
      discrepancyReason ?? null, user.organizationId ?? null, receivedQuantities,
    );
    res.json({ id: req.params.id, status: result?.status ?? 'Received' });
  },

  async complete(req: Request, res: Response) {
    const user = req.user;
    await orderModel.transitionStatus(
      req.params.id as string, 'Completed', 'Received', 'seller', user.id, user.email,
      null, user.organizationId ?? null,
    );
    res.json({ id: req.params.id, status: 'Completed' });
  },

  async reopen(req: Request, res: Response) {
    const user = req.user;
    const { reason } = z.object({ reason: z.string().optional() }).parse(req.body);
    await orderModel.reopen(
      req.params.id as string, 'buyer', user.id, user.email, reason ?? null, user.organizationId ?? null,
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
    const updated = await orderModel.updateCartLine(req.user?.organizationId ?? null, cartId, productId, quantity);
    res.json(updated);
  },

  async removeCartLine(req: Request, res: Response) {
    const cart = await orderModel.getCart(req.user?.organizationId ?? null);
    if (!cart.id) throw Object.assign(new Error('Cart not found'), { statusCode: 404, isOperational: true });
    await orderModel.removeCartLine(req.user?.organizationId ?? null, cart.id as string, req.params.productId as string);
    res.status(204).end();
  },




  async createClaim(req: Request, res: Response) {
    const { id: orderId } = z.object({ id: z.string().uuid() }).parse(req.params);
    await orderModel.assertOrderBuyer(orderId, req.user?.organizationId ?? null);
    const { reason, amount } = z.object({
      reason: z.string().min(2).max(1000),
      amount: z.string().regex(/^\d+\.\d{2}$/).optional(),
    }).parse(req.body);
    const user = req.user;
    const orgId = user.organizationId ?? null;
    const claim = await claimModel.create(randomUUID(), orderId, orgId, reason, user.id, amount ?? null);
    res.status(201).json(claim);
  },

  async listClaims(req: Request, res: Response) {
    const { id: orderId } = z.object({ id: z.string().uuid() }).parse(req.params);
    await orderModel.assertOrderParty(orderId, req.user?.organizationId ?? null, req.user.id);
    const claims = await orderModel.listClaimsByOrder(orderId);
    res.json(claims);
  },

  async createReturnFromOrder(req: Request, res: Response) {
    const { id: orderId } = z.object({ id: z.string().uuid() }).parse(req.params);
    await orderModel.assertOrderBuyer(orderId, req.user?.organizationId ?? null);
    const { reason, pickupRequested } = z.object({ reason: z.string().min(2).max(1000), pickupRequested: z.boolean().default(false) }).parse(req.body);
    const user = req.user;
    const orgId = user.organizationId ?? null;
    const ret = await orderModel.createReturn(randomUUID(), orderId, orgId, { reason, pickupRequested });
    res.status(201).json(ret);
  },
};
