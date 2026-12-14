import { randomUUID } from 'node:crypto';
import { getMongo } from '../db/mongo.js';
import { pool } from '../db/postgres.js';
import { logger } from '../utils/logger.js';

/**
 * Tell every user of an organization that something happened. Notifications are a convenience,
 * so a failure is logged and never undoes the business action that triggered it.
 */
export async function notifyOrg(
  organizationId: string | null,
  note: { title: string; message: string; link?: string },
): Promise<void> {
  if (!organizationId) return;
  try {
    await getMongo().collection('notifications').insertOne({
      id: randomUUID(),
      organizationId,
      userId: null,
      title: note.title,
      message: note.message,
      link: note.link ?? null,
      read: false,
      createdAt: new Date(),
    });
  } catch (err) {
    logger.warn({ event: 'notification.failed', organizationId, error: String(err) }, 'Could not save notification');
  }
}

/** What one person may see: their organization's notifications and their own. */
export const mine = (user: { id: string; organizationId?: string | null | undefined }) => ({
  $or: [{ organizationId: user.organizationId ?? null, userId: null }, { userId: user.id }],
});

/** One unread entry for each sender, moved to the top by every new message. */
export async function notifyMessage(recipientId: string, sender: { id: string; name: string }, text: string): Promise<void> {
  try {
    await getMongo().collection('notifications').updateOne(
      { userId: recipientId, link: `/chat?with=${sender.id}`, read: false },
      {
        $set: { title: `New message from ${sender.name}`, message: text.slice(0, 200), createdAt: new Date() },
        $setOnInsert: { id: randomUUID(), organizationId: null },
      },
      { upsert: true },
    );
  } catch (err) {
    logger.warn({ event: 'notification.failed', recipientId, error: String(err) }, 'Could not save notification');
  }
}

/** Opening a chat also clears its notification. */
export async function readMessages(userId: string, senderId: string): Promise<void> {
  await getMongo().collection('notifications')
    .updateMany({ userId, link: `/chat?with=${senderId}`, read: false }, { $set: { read: true } })
    .catch((err: unknown) => logger.warn({ event: 'notification.failed', userId, error: String(err) }, 'Could not mark as read'));
}

/** Tells the supplier of an order that the buyer did something with it. */
export async function notifyOrderSeller(orderId: string, note: Parameters<typeof notifyOrg>[1]): Promise<void> {
  // The claim or return is already saved, so a failed lookup must not turn it into an error.
  const found = await pool.query<{ seller_organization_id: string; order_number: string }>(
    'SELECT seller_organization_id, order_number FROM orders WHERE id = $1', [orderId],
  ).catch((err: unknown) => logger.warn({ event: 'notification.failed', orderId, error: String(err) }, 'Could not look up the seller'));
  const order = found?.rows[0];
  if (order) await notifyOrg(order.seller_organization_id, { ...note, message: `Order ${order.order_number}: ${note.message}` });
}

/** What the other side of an order is told when its status changes. */
export function orderStatusNote(status: string, orderNumber: string, reason: string | null) {
  const why = reason ? ` Reason: ${reason}` : '';
  switch (status) {
    case 'Approved':
      return { title: `Order ${orderNumber} accepted`, message: `The supplier accepted your order and will prepare it next.${why}` };
    case 'Rejected':
      return { title: `Order ${orderNumber} rejected`, message: `The supplier could not accept this order.${why}` };
    case 'Cancelled':
      return { title: `Order ${orderNumber} cancelled`, message: `The order was cancelled and the reserved stock was released.${why}` };
    case 'Processing':
      return { title: `Order ${orderNumber} is being prepared`, message: 'The supplier is packing your goods. A shipment will follow.' };
    case 'Shipped':
      return { title: `Order ${orderNumber} is on its way`, message: 'Your goods were dispatched. Confirm receipt when they arrive.' };
    case 'Received':
      return { title: `Order ${orderNumber} received`, message: 'The buyer confirmed receipt. Stock moved to the buyer.' };
    case 'Completed':
      return { title: `Order ${orderNumber} completed`, message: 'The order is complete.' };
    case 'Pending':
      return { title: `Order ${orderNumber} reopened`, message: `The order is waiting for a decision again.${why}` };
    default:
      return null;
  }
}
