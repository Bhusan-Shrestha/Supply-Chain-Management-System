import { randomUUID } from 'node:crypto';
import { getMongo } from '../db/mongo.js';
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
