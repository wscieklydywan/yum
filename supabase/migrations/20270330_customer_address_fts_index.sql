-- Prefix search across any word in saved customer addresses (street, postcode, locality).
-- Stored tsvector ('simple') + partial GIN index serves `address_tsv @@ to_tsquery('simple', 'ryb:*')` cleanly.
alter table public.profiles
  add column if not exists address_tsv tsvector
  generated always as (to_tsvector('simple', coalesce(address, ''))) stored;

create index if not exists profiles_klient_address_tsv_idx
  on public.profiles using gin (address_tsv)
  where role = 'klient' and address is not null;
