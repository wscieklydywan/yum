-- Guests have no account: their chat push subscription is linked to the order they placed.
alter table public.public_push_subscriptions add column if not exists order_id uuid references public.orders(id) on delete set null;
create index if not exists public_push_subscriptions_order_id_idx on public.public_push_subscriptions(order_id) where order_id is not null;
