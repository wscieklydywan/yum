-- Link confirmed catering reservations to live Bar & Kitchen workflow orders.
alter table public.orders
  add column if not exists catering_reservation_id bigint references public.catering_reservations(id) on delete set null;

alter table public.catering_reservations
  add column if not exists order_id uuid references public.orders(id) on delete set null;

create index if not exists orders_catering_reservation_idx on public.orders (catering_reservation_id) where catering_reservation_id is not null;
create index if not exists catering_reservations_order_idx on public.catering_reservations (order_id) where order_id is not null;
