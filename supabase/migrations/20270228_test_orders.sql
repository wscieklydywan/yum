-- Test orders: visible only to administrators on the bar and driver boards, in bar chat inboxes and bar chat pushes.
alter table public.orders add column if not exists is_test boolean not null default false;

create index if not exists orders_is_test_idx on public.orders (is_test) where is_test;
