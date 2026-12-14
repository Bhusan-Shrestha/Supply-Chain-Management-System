'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { z } from 'zod';
import { PROVINCES } from '@scms/schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useDistricts } from '@/features/reference/use-reference';
import { api } from '@/lib/api';
import { ApiError } from '@/lib/problem';

const saved = z.object({ id: z.string(), name: z.string(), address: z.record(z.string(), z.unknown()) });
type Saved = z.infer<typeof saved>;

const field = 'h-10 w-full rounded-sm border border-rail-strong bg-surface px-3 text-sm text-ink focus:border-signal focus:outline-none';
const message = (err: unknown) => (err instanceof ApiError ? err.userMessage : 'Something went wrong. Please try again.');
const line = (a: Saved) => [a.address.tole, a.address.localLevelId, a.address.ward ? `Ward ${String(a.address.ward)}` : null].filter(Boolean).join(', ');

/** Asked before every order: confirm where the goods go, or add the address first. */
export function DeliveryAddressDialog({ onConfirm, onClose }: { onConfirm: (addressId: string) => void; onClose: () => void }) {
  const [addresses, setAddresses] = useState<Saved[] | null>(null);
  const [selected, setSelected] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', province: 'Bagmati', districtId: '', localLevelId: '', ward: '', tole: '' });
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const districts = useDistricts(form.province as (typeof PROVINCES)[number]);

  useEffect(() => {
    api
      .get('/addresses', z.array(saved))
      .then((list) => {
        setAddresses(list);
        setSelected((list.find((a) => a.address.isDefault) ?? list[0])?.id ?? '');
        setAdding(list.length === 0);
      })
      .catch((err) => setFailure(message(err)));
  }, []);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFailure(null);
    try {
      const { name, ward, ...address } = form;
      const created = await api.post('/addresses', { name, type: 'delivery', panVat: null, mobile: null, address: { ...address, ward: Number(ward) } }, saved);
      onConfirm(created.id);
    } catch (err) {
      setFailure(message(err));
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/55 sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" aria-label="Delivery address" className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-rail-strong bg-surface p-5 shadow-2xl sm:rounded-md">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="font-display text-xl text-ink">{adding ? 'Add your delivery address' : 'Deliver to this address?'}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-sm p-1.5 text-ink-soft hover:bg-sunken">
            <X className="size-4" />
          </button>
        </div>
        {failure && <Alert tone="danger" className="mb-3">{failure}</Alert>}

        {addresses === null ? (
          <p className="text-sm text-ink-soft">Loading your addresses…</p>
        ) : adding ? (
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-ink sm:col-span-2">Name this address
              <input className={field} value={form.name} onChange={set('name')} required maxLength={100} placeholder="Main store" />
            </label>
            <label className="text-sm text-ink">Province
              <select className={field} value={form.province} onChange={(e) => setForm((f) => ({ ...f, province: e.target.value, districtId: '' }))}>
                {PROVINCES.map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label className="text-sm text-ink">District
              <select className={field} value={form.districtId} onChange={set('districtId')} required>
                <option value="">Choose…</option>
                {(districts.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <label className="text-sm text-ink sm:col-span-2">Municipality
              <input className={field} value={form.localLevelId} onChange={set('localLevelId')} required maxLength={100} />
            </label>
            <label className="text-sm text-ink">Ward
              <input className={field} type="number" min={1} max={40} value={form.ward} onChange={set('ward')} required />
            </label>
            <label className="text-sm text-ink">Street / tole
              <input className={field} value={form.tole} onChange={set('tole')} required maxLength={120} />
            </label>
            <div className="flex justify-end gap-2 sm:col-span-2">
              {addresses.length > 0 && <Button type="button" variant="secondary" onClick={() => setAdding(false)}>Back</Button>}
              <Button type="submit" loading={saving}>Save and place order</Button>
            </div>
          </form>
        ) : (
          <>
            <ul className="space-y-2">
              {addresses.map((a) => (
                <li key={a.id}>
                  <label className="flex cursor-pointer gap-3 rounded-md border border-rail p-3 has-[:checked]:border-signal has-[:checked]:bg-signal-soft">
                    <input type="radio" name="address" checked={selected === a.id} onChange={() => setSelected(a.id)} />
                    <span className="text-sm text-ink"><span className="block font-medium">{a.name}</span><span className="text-ink-soft">{line(a)}</span></span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap justify-between gap-2">
              <Button type="button" variant="secondary" onClick={() => setAdding(true)}>Add another address</Button>
              <Button type="button" onClick={() => onConfirm(selected)}>Yes, place order</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
