'use client';

import { useState } from 'react';
import { CheckCircle2, Clock3 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { useUser } from '@/providers/auth';

type Action = 'approve' | 'reject' | 'cancel' | 'process' | 'ship' | 'receive' | 'complete' | 'reopen';

interface ActionableOrder {
  id: string;
  status: string;
  paymentStatus?: string | undefined;
  sellerOrganizationId: string;
  buyerOrganizationId: string | null;
  sellerOrganizationName?: string | null | undefined;
  buyerOrganizationName?: string | null | undefined;
}

/** The next step this organization can take on an order. Shared by the order page and tracking. */
export function OrderActions({ order, onChanged }: { order: ActionableOrder; onChanged: () => Promise<void> }) {
  const me = useUser();
  const [working, setWorking] = useState<Action | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const transition = async (action: Action) => {
    setWorking(action);
    setFailure(null);
    try {
      await api.post(`/orders/${order.id}/${action}`, {});
      await onChanged();
    } catch (err) {
      setFailure(err instanceof ApiError ? err.userMessage : `Failed to ${action} order`);
    } finally {
      setWorking(null);
    }
  };

  const content = () => {
  const isSeller = order.sellerOrganizationId === me.organization?.id;
  const isBuyer = order.buyerOrganizationId === me.organization?.id;
  const busy = working !== null;
  const act = (action: Parameters<typeof transition>[0], label: string, variant: 'primary' | 'secondary' = 'primary') => (
    <Button key={action} className="w-full" variant={variant} onClick={() => void transition(action)} loading={working === action} disabled={busy}>
      {label}
    </Button>
  );
  const hint = (text: string) => <p className="text-sm text-ink-soft">{text}</p>;
  const buyerName = order.buyerOrganizationName ?? 'The buyer';
  const sellerName = order.sellerOrganizationName ?? 'the supplier';
  switch (order.status) {
    case 'Pending':
      return isSeller
        ? <>{hint(`${buyerName} wants these goods. Accept the order to start, or reject it.`)}{act('approve', 'Accept order')}{act('reject', 'Reject order', 'secondary')}</>
        : <>{hint(order.paymentStatus === 'awaiting' ? `Payment was not completed. ${sellerName} has not seen this order, and it cancels itself within the hour.` : `Waiting for ${sellerName} to accept your order.`)}{isBuyer && act('cancel', 'Cancel order', 'secondary')}</>;
    case 'Approved':
      return isSeller
        ? <>{hint('Accepted. Start packing when you are ready.')}{act('process', 'Start processing')}{act('reject', 'Reject order', 'secondary')}</>
        : <>{hint(`${sellerName} accepted your order and will pack it soon.`)}{isBuyer && act('cancel', 'Cancel order', 'secondary')}</>;
    case 'Processing':
      return isSeller
        ? <>{hint('Pack the goods, then mark the order as shipped. Create a shipment on the Shipments page to add a carrier and tracking number.')}{act('ship', 'Mark as shipped')}{act('reject', 'Reject order', 'secondary')}</>
        : <>{hint(`${sellerName} is packing your order.`)}{isBuyer && act('cancel', 'Cancel order', 'secondary')}</>;
    case 'Shipped':
      return isBuyer
        ? <>{hint('Your goods are on the way. Confirm when they arrive: the stock is added to your inventory.')}{act('receive', 'Confirm goods received')}</>
        : hint(`Shipped. ${buyerName} will confirm when the goods arrive.`);
    case 'Received':
      return isSeller
        ? <>{hint('The buyer received the goods. Close the order.')}{act('complete', 'Complete order')}</>
        : hint('You received the goods. The supplier will close the order.');
    case 'Cancelled':
      return isBuyer
        ? <>{hint('You cancelled this order. You can reopen it if the stock is still available.')}{act('reopen', 'Reopen order', 'secondary')}</>
        : hint('The buyer cancelled this order.');
    case 'Completed':
      return <p className="flex items-center gap-2 text-sm text-ok"><CheckCircle2 className="size-4" aria-hidden /> This order is complete.</p>;
    default:
      return <p className="flex items-center gap-2 text-sm text-danger"><Clock3 className="size-4" aria-hidden /> This order was rejected.</p>;
  }
  };

  return (
    <div className="space-y-2">
      {failure && <Alert tone="danger">{failure}</Alert>}
      {content()}
    </div>
  );
}
