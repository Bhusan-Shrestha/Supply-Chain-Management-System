-- Payments (Khalti / cash) and the seller's credit setting.

-- This file runs at every start, so every statement is written to be harmless when repeated.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method character varying(10) NOT NULL DEFAULT 'cod',
  -- awaiting = the buyer has not finished the first payment step; the seller cannot see the order yet.
  ADD COLUMN IF NOT EXISTS payment_status character varying(10) NOT NULL DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS due_date date;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_payment_method_check') THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('online', 'credit', 'cod'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_payment_status_check') THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_payment_status_check CHECK (payment_status IN ('awaiting', 'unpaid', 'partial', 'paid'));
  END IF;
END $$;

-- A seller either offers credit to all its buyers or not: half at order time, the rest within due_days.
CREATE TABLE IF NOT EXISTS public.credit_terms (
    seller_organization_id uuid NOT NULL PRIMARY KEY REFERENCES public.organizations(id),
    due_days integer NOT NULL CHECK (due_days BETWEEN 1 AND 365),
    active boolean NOT NULL DEFAULT true,
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    order_id uuid NOT NULL REFERENCES public.orders(id),
    kind character varying(10) NOT NULL CHECK (kind IN ('full', 'advance', 'balance')),
    channel character varying(10) NOT NULL CHECK (channel IN ('khalti', 'cash')),
    amount_paisa bigint NOT NULL CHECK (amount_paisa > 0),
    status character varying(10) NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated', 'completed', 'failed', 'refunded')),
    pidx text UNIQUE,
    transaction_id text,
    created_by uuid,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    completed_at timestamp with time zone,
    refunded_at timestamp with time zone
);

-- One finished payment per kind and order, so a repeated callback or double click cannot pay twice.
CREATE UNIQUE INDEX IF NOT EXISTS payments_one_completed_per_kind
  ON public.payments (order_id, kind) WHERE status = 'completed';
CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments (order_id);

-- Orders finished before payments existed were settled outside the app: show them as paid, once.
-- (The date keeps this repeatable statement from touching any order made after the feature went live.)
UPDATE public.orders SET payment_status = 'paid'
 WHERE payment_method = 'cod' AND payment_status = 'unpaid' AND status = 'Completed'
   AND created_at < TIMESTAMPTZ '2026-12-15 00:00:00+00'
   AND NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.order_id = public.orders.id);
