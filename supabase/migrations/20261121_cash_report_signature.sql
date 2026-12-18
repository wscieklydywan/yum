-- Cash reports carry one signature; payment fixes made inside the report are signed by it when the report is saved.
alter table public.cash_reports add column if not exists signed_by text check (signed_by is null or char_length(signed_by) between 2 and 80); alter table public.order_payment_changes alter column changed_by_name drop not null;
