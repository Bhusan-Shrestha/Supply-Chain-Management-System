-- eSewa joins Khalti as an online way to pay. Repeatable: the check is dropped and put back each start.
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_channel_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_channel_check CHECK (channel IN ('khalti', 'esewa', 'cash'));
