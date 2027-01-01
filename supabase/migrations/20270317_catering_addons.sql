-- Optional extra items (drinks, snacks, sauces) attached to catering reservations.
alter table public.catering_reservations
  add column if not exists addons jsonb not null default '{}'::jsonb;
