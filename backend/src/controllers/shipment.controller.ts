// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { shipmentModel } from '../models/shipment.model.js';
import { getMongo } from '../db/mongo.js';
import { z } from 'zod';

const crypto = { randomUUID };

export const shipmentController = {
  async listShipments(req: Request, res: Response) {
    const user = req.user;
    const shipments = await shipmentModel.listShipments(
      user.organizationId ?? null, user.id, false,
    );
    res.json(shipments);
  },

  async createShipment(req: Request, res: Response) {
    const { orderId } = z.object({ orderId: z.string().uuid() }).parse(req.body);
    const id = crypto.randomUUID();
    const user = req.user;
    const created = await shipmentModel.createShipment(
      id, orderId, user.organizationId ?? null, user.id,
    );
    if (!created) throw Object.assign(new Error('Order not found'), { statusCode: 404, isOperational: true });
    res.status(201).json(created);
  },

  async getShipment(req: Request, res: Response) {
    const user = req.user;
    const shipment = await shipmentModel.getShipment(
      req.params.id as string, user.organizationId ?? null, user.id, false,
    );
    if (!shipment) throw Object.assign(new Error('Shipment not found'), { statusCode: 404, isOperational: true });
    res.json(shipment);
  },

  async assignShipment(req: Request, res: Response) {
    const { carrier } = z.object({ carrier: z.string().min(1).max(100) }).parse(req.body);
    const user = req.user;
    const result = await shipmentModel.assignShipment(
      req.params.id as string, carrier, user.organizationId ?? null, user.id,
    );
    if (!result) throw Object.assign(new Error('Shipment not found or invalid status'), { statusCode: 404, isOperational: true });
    res.json(result);
  },

  async dispatchShipment(req: Request, res: Response) {
    const { trackingNumber } = z.object({ trackingNumber: z.string().min(1).max(100) }).parse(req.body);
    const user = req.user;
    const result = await shipmentModel.dispatchShipment(
      req.params.id as string, trackingNumber, user.organizationId ?? null, user.id,
    );
    if (!result) throw Object.assign(new Error('Shipment not found or invalid status'), { statusCode: 404, isOperational: true });
    res.json(result);
  },

  async deliverShipment(req: Request, res: Response) {
    const user = req.user;
    const result = await shipmentModel.deliverShipment(
      req.params.id as string, user.organizationId ?? null, user.id,
    );
    if (!result) throw Object.assign(new Error('Shipment not found or invalid status'), { statusCode: 404, isOperational: true });

    // Notify buyer that order has been delivered
    try {
      const shipment = await shipmentModel.getShipment(
        req.params.id as string, user.organizationId ?? null, user.id, false,
      );
      if (shipment) {
        const orderId = (shipment as any).orderId;
        const orderDetail = await (await import('../db/postgres.js')).pool.query<{
          order_number: string;
          buyer_organization_id: string | null;
          seller_organization_id: string;
        }>(
          `SELECT o.order_number, o.buyer_organization_id, o.seller_organization_id
           FROM orders o WHERE o.id = $1`,
          [orderId],
        );
        const order = orderDetail.rows[0];
        if (order && order.buyer_organization_id) {
          const db = getMongo();
          await db.collection('notifications').insertOne({
            id: randomUUID(),
            organizationId: order.buyer_organization_id,
            userId: null,
            title: 'Order Delivered',
            message: `Your order ${order.order_number} has been delivered.`,
            read: false,
            createdAt: new Date(),
          });
        }
      }
    } catch (notifyErr) {
      // eslint-disable-next-line no-console
      console.warn({ event: 'shipment.notification_failed', shipmentId: req.params.id, error: String(notifyErr) });
    }

    res.json(result);
  },

  async returnShipment(req: Request, res: Response) {
    const { reason } = z.object({ reason: z.string().min(1).max(200).optional() }).parse(req.body);
    const user = req.user;
    const result = await shipmentModel.returnShipment(
      req.params.id as string, reason ?? 'Return to sender', user.organizationId ?? null,
      user.id,
    );
    if (!result) throw Object.assign(new Error('Shipment not found or invalid status'), { statusCode: 404, isOperational: true });
    res.json(result);
  },
};


