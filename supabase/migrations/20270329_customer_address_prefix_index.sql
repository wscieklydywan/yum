-- Prefix search of club customers by saved delivery address (workshop customer list).
-- Stored generated column + text_pattern_ops keeps `address_lower like 'prefix%'` as an index range scan.
alter table public.profiles
  add column if not exists address_lower text generated always as (lower(btrim(address))) stored;

create index if not exists profiles_klient_address_prefix_idx
  on public.profiles (address_lower text_pattern_ops)
  where role = 'klient' and address is not null;
