// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { shipmentModel } from '../models/shipment.model.js';
import { z } from 'zod';

const crypto = { randomUUID };

export const shipmentController = {
  async listShipments(req: Request, res: Response) {
    const user = req.user;
    const shipments = await shipmentModel.listShipments(
      user.organizationId ?? null, user.id, user.kind === 'platform_admin',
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
      req.params.id as string, user.organizationId ?? null, user.id, user.kind === 'platform_admin',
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


