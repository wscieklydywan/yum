-- Catering & Sylwester advance reservations (Party Box, Business Box).
-- Public submissions go through POST /api/catering/reservations (service_role);
-- staff manage statuses in Warsztat via /api/workshop/catering.

create table if not exists public.catering_reservations (
  id bigint generated always as identity primary key,
  reference text not null unique,
  package_slug text not null,
  package_name text not null,
  quantity integer not null default 1 check (quantity between 1 and 20),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  total_price numeric(10,2) not null check (total_price >= 0),
  occasion text not null,
  event_date date not null,
  time_slot text not null,
  fulfillment text not null check (fulfillment in ('pickup', 'delivery')),
  address text,
  flavors jsonb not null default '{}'::jsonb,
  customer_name text not null,
  phone text not null,
  email text,
  notes text,
  status text not null default 'new' check (status in ('new', 'confirmed', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists catering_reservations_event_date_idx on public.catering_reservations (event_date, created_at desc);
create index if not exists catering_reservations_status_idx on public.catering_reservations (status, created_at desc);

alter table public.catering_reservations enable row level security;
