'use client';

import { useEffect, useState } from 'react';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';
import { GATEWAY_LABEL, type Gateway } from './pay-online';

const offerSchema = z.object({ offer: z.object({ dueDays: z.number() }).nullable() });

export type PaymentChoice = { paymentMethod: 'online' | 'credit' | 'cod'; advanceChannel: 'khalti' | 'cash'; gateway: Gateway };

/** Asked before every order: pay all online, pay half now and half later on credit, or pay cash on delivery. */
export function PaymentChoiceDialog({ sellerId, sellerName, onConfirm, onClose }: {
  sellerId: string; sellerName: string; onConfirm: (choice: PaymentChoice) => void; onClose: () => void;
}) {
  const [offer, setOffer] = useState<z.infer<typeof offerSchema>['offer'] | undefined>(undefined);
  const [failure, setFailure] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentChoice['paymentMethod']>('online');
  const [gateway, setGateway] = useState<Gateway>('khalti');
  const [cashAdvance, setCashAdvance] = useState(false);
  // Pay online picks its gateway on a second screen.
  const [pickingGateway, setPickingGateway] = useState(false);

  useEffect(() => {
    api.get(`/credit/offer/${sellerId}`, offerSchema)
      .then((r) => setOffer(r.offer))
      .catch((err) => { setOffer(null); setFailure(err instanceof ApiError ? err.userMessage : 'Could not check credit'); });
  }, [sellerId]);

  const canConfirm = method !== 'credit' || !!offer;
  const row = 'flex cursor-pointer gap-3 rounded-md border border-rail p-3 has-[:checked]:border-signal has-[:checked]:bg-signal-soft';

  const gatewayPicker = (cashPicked: boolean) => (['khalti', 'esewa'] as const).map((g) => (
    <label key={g} className="flex items-center gap-2">
      <input type="radio" name="gateway" checked={!cashPicked && gateway === g} onChange={() => { setGateway(g); setCashAdvance(false); }} /> {GATEWAY_LABEL[g]}
    </label>
  ));

  return (
    <Modal label="How do you want to pay?" onClose={onClose} className="max-w-md">
      <div className="p-5">
        <h2 className="font-display text-xl text-ink">How do you want to pay {sellerName}?</h2>
        <p className="mt-1 text-xs text-ink-soft">Your order reaches the supplier once this first step is done. Online payment runs in test mode: no real money moves.</p>
        {failure && <Alert tone="danger" className="mt-3">{failure}</Alert>}
        {pickingGateway ? (
        <div className="mt-4 space-y-2">
          {(['khalti', 'esewa'] as const).map((g) => (
            <label key={g} className={row}>
              <input type="radio" name="gateway" checked={gateway === g} onChange={() => setGateway(g)} />
              <span className="text-sm font-medium text-ink">{GATEWAY_LABEL[g]}</span>
            </label>
          ))}
        </div>
        ) : (
        <div className="mt-4 space-y-2">
          <label className={row}>
            <input type="radio" name="method" checked={method === 'online'} onChange={() => setMethod('online')} />
            <span className="text-sm text-ink"><span className="block font-medium">Pay online</span><span className="text-ink-soft">Pay everything now.</span></span>
          </label>
          <label className={row}>
            <input type="radio" name="method" checked={method === 'cod'} onChange={() => setMethod('cod')} />
            <span className="text-sm text-ink"><span className="block font-medium">Cash on delivery</span><span className="text-ink-soft">Pay everything in cash when it arrives.</span></span>
          </label>
          <label className={`${row} ${offer ? '' : 'opacity-60'}`}>
            <input type="radio" name="method" disabled={!offer} checked={method === 'credit'} onChange={() => setMethod('credit')} />
            <span className="text-sm text-ink">
              <span className="block font-medium">Credit</span>
              <span className="text-ink-soft">{offer === undefined ? 'Checking…' : offer ? `Pay half now and the rest within ${offer.dueDays} days.` : `${sellerName} does not give credit.`}</span>
            </span>
          </label>
        </div>
        )}

        {method === 'credit' && offer && (
          <div className="mt-3 space-y-3 rounded-md border border-rail bg-sunken/40 p-3 text-sm text-ink">
            <p>Pay half now, by:</p>
            <div className="flex flex-wrap gap-4">
              {gatewayPicker(cashAdvance)}
              <label className="flex items-center gap-2"><input type="radio" name="gateway" checked={cashAdvance} onChange={() => setCashAdvance(true)} /> Cash on delivery</label>
            </div>
            <p className="text-ink-soft">The other half is due within <strong>{offer.dueDays} days</strong> of ordering, online or in cash.</p>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          {pickingGateway
            ? <Button type="button" variant="secondary" onClick={() => setPickingGateway(false)}>Back</Button>
            : <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>}
          {method === 'online' && !pickingGateway
            ? <Button type="button" onClick={() => setPickingGateway(true)}>Continue</Button>
            : <Button type="button" disabled={!canConfirm} onClick={() => onConfirm({ paymentMethod: method, advanceChannel: method === 'credit' && cashAdvance ? 'cash' : 'khalti', gateway })}>
                Place order
              </Button>}
        </div>
      </div>
    </Modal>
  );
}
