// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { getMongo } from '../db/mongo.js';
import { notificationModel } from '../models/notification.model.js';
import { z } from 'zod';

const crypto = { randomUUID };

export const notificationController = {
  async listNotifications(req: Request, res: Response) {
    const db = getMongo();
    const orgId = req.user?.organizationId ?? null;
    const limit = Math.min(Number(req.query.limit ?? 50), 100);
    const cursor = req.query.cursor as string | undefined;

    const query: any = { organizationId: orgId };
    if (cursor) {
      query.createdAt = { $lt: new Date(cursor) };
    }

    const messages = await db.collection('notifications')
      .find(query)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .toArray();

    const hasMore = messages.length > limit;
    const items = hasMore ? messages.slice(0, -1) : messages;
    const nextCursor = items.length > 0 ? items[items.length - 1]?.createdAt : undefined;

    res.json({
      items,
      meta: { total: items.length, hasMore, nextCursor },
    });
  },

  async createNotification(req: Request, res: Response) {
    const { title, message, userId } = z.object({
      title: z.string().min(1).max(120),
      message: z.string().min(1).max(500),
      userId: z.string().uuid().optional(),
    }).parse(req.body);
    const db = getMongo();
    const id = crypto.randomUUID();
    const doc = {
      id, organizationId: req.user?.organizationId ?? null,
      userId: userId ?? null, title, message, read: false, createdAt: new Date(),
    };
    await db.collection('notifications').insertOne(doc);
    res.status(201).json(doc);
  },

  async markNotificationRead(req: Request, res: Response) {
    const db = getMongo();
    await db.collection('notifications').updateOne(
      { id: req.params.id, organizationId: req.user?.organizationId ?? null },
      { $set: { read: true } },
    );
    res.json({ id: req.params.id as string, read: true });
  },

  async createAuditEvent(req: Request, res: Response) {
    const { action, resourceType, resourceId, oldValue, newValue } = z.object({
      action: z.string().min(1).max(100),
      resourceType: z.string().min(1).max(100),
      resourceId: z.string().uuid().optional(),
      oldValue: z.string().optional(),
      newValue: z.string().optional(),
    }).parse(req.body);
    const db = getMongo();
    const id = crypto.randomUUID();
    const doc = {
      id, organizationId: req.user?.organizationId ?? null,
      actorId: req.user?.id, actorName: req.user?.email,
      action, resourceType, resourceId: resourceId ?? null,
      oldValue: oldValue ?? null, newValue: newValue ?? null,
      ipAddress: req.ip, createdAt: new Date(),
    };
    await db.collection('audit_events').insertOne(doc);
    res.status(201).json(doc);
  },

  async listAuditEvents(req: Request, res: Response) {
    const db = getMongo();
    const orgId = req.user?.organizationId ?? null;
    const limit = Math.min(Number(req.query.limit ?? 100), 500);
    const cursor = req.query.cursor as string | undefined;

    const query: any = { organizationId: orgId };
    if (cursor) {
      query.createdAt = { $lt: new Date(cursor) };
    }

    const events = await db.collection('audit_events')
      .find(query)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .toArray();

    const hasMore = events.length > limit;
    const items = hasMore ? events.slice(0, -1) : events;
    const nextCursor = items.length > 0 ? items[items.length - 1]?.createdAt : undefined;

    res.json({
      items,
      meta: { total: items.length, hasMore, nextCursor },
    });
  },

  async prepareFile(req: Request, res: Response) {
    const { filename, contentType } = z.object({
      filename: z.string().min(1).max(255),
      contentType: z.string().min(1).max(100),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const prepared = await notificationModel.prepareFile(id, orgId, filename, contentType);
    res.status(201).json(prepared);
  },

  async verifyFile(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const verified = await notificationModel.verifyFile(req.params.id as string, orgId);
    res.json(verified);
  },

  async getFile(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const file = await notificationModel.getFile(req.params.id as string, orgId);
    if (!file) throw Object.assign(new Error('File not found'), { statusCode: 404, isOperational: true });
    res.json(file);
  },

  getSignedUrl(req: Request, res: Response) {
    res.json({
      id: req.params.id as string,
      signedUrl: `/api/v1/files/${req.params.id as string}/download`,
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    });
  },

  async listChatMessages(req: Request, res: Response) {
    const db = getMongo();
    const orgId = req.user?.organizationId ?? null;
    const limit = Math.min(Number(req.query.limit ?? 50), 100);
    const cursor = req.query.cursor as string | undefined;
    const orderId = req.query.orderId as string | undefined;

    const query: any = { organizationId: orgId };
    if (orderId) {
      query.orderId = orderId;
    }
    if (cursor) {
      query.createdAt = { $lt: new Date(cursor) };
    }

    const messages = await db.collection('chat_messages')
      .find(query)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .toArray();

    const hasMore = messages.length > limit;
    const items = hasMore ? messages.slice(0, -1) : messages;
    const nextCursor = items.length > 0 ? items[items.length - 1]?.createdAt : undefined;

    res.json({
      items: items.reverse(),
      meta: { total: items.length, hasMore, nextCursor },
    });
  },

  async createChatMessage(req: Request, res: Response) {
    const { orderId, senderName, senderType, message } = z.object({
      orderId: z.string().uuid().optional(),
      senderName: z.string().min(1).max(120),
      senderType: z.enum(['seller', 'buyer', 'customer', 'system']),
      message: z.string().min(1).max(2000),
    }).parse(req.body);
    const db = getMongo();
    const id = crypto.randomUUID();
    const doc = {
      id, orderId: orderId ?? null,
      organizationId: req.user?.organizationId ?? null,
      senderId: req.user?.id, senderName, senderType, message, createdAt: new Date(),
    };
    await db.collection('chat_messages').insertOne(doc);
    res.status(201).json(doc);
  },

  /** Cleanup notifications older than 90 days (retention policy). */
  async cleanupNotifications(_req: Request, res: Response) {
    const db = getMongo();
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const result = await db.collection('notifications').deleteMany({
      createdAt: { $lt: cutoff },
    });
    res.json({ deletedCount: result.deletedCount, cutoff: cutoff.toISOString() });
  },

  /** Cleanup audit events older than 1 year (retention policy). */
  async cleanupAuditEvents(_req: Request, res: Response) {
    const db = getMongo();
    const cutoff = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    const result = await db.collection('audit_events').deleteMany({
      createdAt: { $lt: cutoff },
    });
    res.json({ deletedCount: result.deletedCount, cutoff: cutoff.toISOString() });
  },

  /** Cleanup old chat messages older than 1 year. */
  async cleanupChatMessages(_req: Request, res: Response) {
    const db = getMongo();
    const cutoff = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    const result = await db.collection('chat_messages').deleteMany({
      createdAt: { $lt: cutoff },
    });
    res.json({ deletedCount: result.deletedCount, cutoff: cutoff.toISOString() });
  },
};


