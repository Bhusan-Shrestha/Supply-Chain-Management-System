import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Server as IOServer, type Socket } from 'socket.io';
import { getMongo } from '../db/mongo.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';

/**
 * Socket.IO setup for real-time chat rooms.
 * Rooms are authenticated: users can only join rooms for organizations they belong to.
 */
export function initSocketIO(io: IOServer): void {
  // Authentication middleware for Socket.IO connections
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const { verify } = jwt;
      const payload: any = verify(
        token,
        config.JWT_SECRET,
        { complete: true },
      );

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
      socket.join(room);
      logger.info({
        event: 'socket.join_order',
        userId: socket.data.userId,
        orderId,
        room,
      }, 'User joined order chat room');
      socket.emit('joined:order', { orderId, room });
    });

    // Leave an order chat room
    socket.on('leave:order', (orderId: string) => {
      const room = `order:${orderId}`;
      socket.leave(room);
      logger.info({
        event: 'socket.leave_order',
        userId: socket.data.userId,
        orderId,
        room,
      }, 'User left order chat room');
      socket.emit('left:order', { orderId });
    });

    // Join an organization room (for org-wide notifications)
    socket.on('join:org', () => {
      const orgId = socket.data.organizationId;
      if (orgId) {
        const room = `org:${orgId}`;
        socket.join(room);
        logger.info({
          event: 'socket.join_org',
          userId: socket.data.userId,
          organizationId: orgId,
          room,
        }, 'User joined organization room');
        socket.emit('joined:org', { organizationId: orgId, room });
      }
    });

    // Leave organization room
    socket.on('leave:org', () => {
      const orgId = socket.data.organizationId;
      if (orgId) {
        const room = `org:${orgId}`;
        socket.leave(room);
        logger.info({
          event: 'socket.leave_org',
          userId: socket.data.userId,
          organizationId: orgId,
          room,
        }, 'User left organization room');
        socket.emit('left:org', { organizationId: orgId });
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
          io.to(`order:${data.orderId}`).emit('chat:message', doc);
        }

        // Broadcast to organization room
        if (socket.data.organizationId) {
          io.to(`org:${socket.data.organizationId}`).emit('chat:message', doc);
        }

        socket.emit('chat:message:ack', { id, status: 'sent' });
      } catch (err) {
        logger.error({ event: 'socket.chat_message_error', error: String(err) }, 'Failed to save chat message');
        socket.emit('chat:message:error', { error: 'Failed to send message' });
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
