alter table public.orders
  add column if not exists buyer_name text,
  add column if not exists buyer_invoice_requested boolean not null default false,
  add column if not exists ksef_invoice_number text;

notify pgrst, 'reload schema';
