-- Per-package configurable optional add-ons ("Dodaj do zamówienia").
alter table public.catering_packages
  add column if not exists addons jsonb;
