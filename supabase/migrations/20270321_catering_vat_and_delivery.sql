-- Box VAT mode (single VAT rate vs per-item breakdown) + delivery fee on catering reservations.
alter table public.catering_packages
  add column if not exists vat text not null default 'B' check (vat in ('A', 'B', 'C', 'D')),
  add column if not exists vat_mode text not null default 'single' check (vat_mode in ('single', 'items')),
  add column if not exists item_breakdown jsonb not null default '[]'::jsonb;

alter table public.catering_reservations
  add column if not exists delivery_fee numeric(10,2) not null default 0 check (delivery_fee >= 0);
