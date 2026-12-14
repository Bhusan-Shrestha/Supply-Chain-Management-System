// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { getMongo } from '../db/mongo.js';
import { parsePagination } from '../utils/pagination.js';


export const notificationController = {
  async listNotifications(req: Request, res: Response) {
    const db = getMongo();
    const orgId = req.user?.organizationId ?? null;
    const { limit } = parsePagination(req.query);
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

    const unread = await db.collection('notifications').countDocuments({ organizationId: orgId, read: false });
    res.json({
      data: items,
      items,
      meta: { total: items.length, page: 1, limit: limit, unread },
    });
  },


  async markNotificationRead(req: Request, res: Response) {
    const db = getMongo();
    await db.collection('notifications').updateOne(
      { id: req.params.id, organizationId: req.user?.organizationId ?? null },
      { $set: { read: true } },
    );
    res.json({ id: req.params.id as string, read: true });
  },

  async markAllRead(req: Request, res: Response) {
    const db = getMongo();
    // ?section=orders marks only what belongs to that screen.
    const sections: Record<string, RegExp> = { orders: /^\/orders\//, reviews: /^\/reviews/, returns: /^\/returns/, claims: /^\/claims/ };
    const section = sections[String(req.query.section)];
    const result = await db.collection('notifications').updateMany(
      { organizationId: req.user?.organizationId ?? null, read: false, ...(section && { link: section }) },
      { $set: { read: true } },
    );
    res.json({ updated: result.modifiedCount });
  },








};


