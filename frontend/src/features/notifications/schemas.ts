import { z } from 'zod';

export const notificationItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  message: z.string(),
  link: z.string().nullable().optional(),
  read: z.boolean(),
  createdAt: z.string(),
});
export type NotificationItem = z.infer<typeof notificationItemSchema>;

export const notificationsResponseSchema = z.object({
  data: z.array(notificationItemSchema),
  meta: z.object({ total: z.number(), unread: z.number().optional() }),
});
