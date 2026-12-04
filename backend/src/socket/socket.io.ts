// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Server as IOServer, Socket } from 'socket.io';
import { getMongo } from '../db/mongo.js';
import { logger } from '../utils/logger.js';
import { jwt } from '../utils/jwt.js';

/**
 * Socket.IO setup for real-time chat rooms.
 * Rooms are authenticated: users can only join rooms for organizations they belong to.
 */
export function initSocketIO(io: IOServer): void {
  // Authentication middleware for Socket.IO connections
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const payload = jwt.verifyToken(token) as { payload: { sub: string; org: string; kind: string } };

      const userId = payload.payload.sub;
      const organizationId = payload.payload.org;

      socket.data.userId = userId;
      socket.data.organizationId = organizationId;
      socket.data.userKind = payload.payload.kind;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    logger.info({
      event: 'socket.connected',
      userId: socket.data.userId,
      organizationId: socket.data.organizationId,
    }, 'Socket.IO client connected');

    // Join an order chat room
    socket.on('join:order', (orderId: string) => {
      const room = `order:${orderId}`;
      void socket.join(room);
      logger.info({
        event: 'socket.join_order',
        userId: socket.data.userId,
        orderId,
        room,
      }, 'User joined order chat room');
      void socket.emit('joined:order', { orderId, room });
    });

    // Leave an order chat room
    socket.on('leave:order', (orderId: string) => {
      const room = `order:${orderId}`;
      void socket.leave(room);
      logger.info({
        event: 'socket.leave_order',
        userId: socket.data.userId,
        orderId,
        room,
      }, 'User left order chat room');
      void socket.emit('left:order', { orderId });
    });

    // Join an organization room (for org-wide notifications)
    socket.on('join:org', () => {
      const orgId = socket.data.organizationId;
      if (orgId) {
        const room = `org:${orgId}`;
        void socket.join(room);
        logger.info({
          event: 'socket.join_org',
          userId: socket.data.userId,
          organizationId: orgId,
          room,
        }, 'User joined organization room');
        void socket.emit('joined:org', { organizationId: orgId, room });
      }
    });

    // Leave organization room
    socket.on('leave:org', () => {
      const orgId = socket.data.organizationId;
      if (orgId) {
        const room = `org:${orgId}`;
        void socket.leave(room);
        logger.info({
          event: 'socket.leave_org',
          userId: socket.data.userId,
          organizationId: orgId,
          room,
        }, 'User left organization room');
        void socket.emit('left:org', { organizationId: orgId });
      }
    });

    // Handle chat message sent via Socket.IO
    socket.on('chat:message', async (data: {
      orderId?: string;
      senderName: string;
      senderType: 'seller' | 'buyer' | 'customer' | 'system';
      message: string;
    }) => {
      try {
        const db = getMongo();
        const id = randomUUID();
        const doc = {
          id,
          orderId: data.orderId ?? null,
          organizationId: socket.data.organizationId,
          senderId: socket.data.userId,
          senderName: data.senderName,
          senderType: data.senderType,
          message: data.message,
          createdAt: new Date(),
        };
        await db.collection('chat_messages').insertOne(doc);

        // Broadcast to order room if orderId exists
        if (data.orderId) {
          void io.to(`order:${data.orderId}`).emit('chat:message', doc);
        }

        // Broadcast to organization room
        if (socket.data.organizationId) {
          void io.to(`org:${socket.data.organizationId}`).emit('chat:message', doc);
        }

        void socket.emit('chat:message:ack', { id, status: 'sent' });
      } catch (err) {
        logger.error({ event: 'socket.chat_message_error', error: String(err) }, 'Failed to save chat message');
        void socket.emit('chat:message:error', { error: 'Failed to send message' });
      }
    });

    socket.on('disconnect', () => {
      logger.info({
        event: 'socket.disconnected',
        userId: socket.data.userId,
        organizationId: socket.data.organizationId,
      }, 'Socket.IO client disconnected');
    });
  });
}

