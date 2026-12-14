-- Direct messages between users. A message may carry a link to one product.
CREATE TABLE public.messages (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    sender_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    recipient_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    body text DEFAULT '' NOT NULL,
    product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_at timestamp with time zone
);

CREATE INDEX idx_messages_pair ON public.messages (sender_id, recipient_id, created_at);
CREATE INDEX idx_messages_recipient ON public.messages (recipient_id, read_at);
