-- KSeF 2.0 (FA(3)) module: seller settings, encrypted API token, sequential invoice counter, and issued invoices.
-- All tables are server-only (service role); RLS is enabled with no anon/authenticated policies so tokens and invoices never leak.

create table if not exists public.ksef_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  environment text not null default 'test' check (environment in ('test', 'demo', 'prod')),
  seller_nip text not null default '',
  seller_name text not null default '',
  seller_address_line1 text not null default '',
  seller_address_line2 text not null default '',
  seller_country text not null default 'PL',
  seller_email text not null default '',
  seller_phone text not null default '',
  seller_bank_account text not null default '',
  invoice_prefix text not null default 'FV',
  invoice_city text not null default '',
  ksef_token_encrypted text,
  token_hint text,
  token_expires_at date,
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_message text,
  updated_at timestamptz not null default now()
);

insert into public.ksef_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.ksef_counters (
  prefix text not null,
  year integer not null,
  month integer not null,
  last_number integer not null default 0,
  primary key (prefix, year, month)
);

create table if not exists public.ksef_invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders (id) on delete set null,
  order_number integer,
  invoice_number text not null unique,
  issue_date date not null,
  sale_date date not null,
  environment text not null check (environment in ('test', 'demo', 'prod')),
  seller_nip text not null,
  seller_name text not null,
  seller_address_line1 text not null,
  seller_address_line2 text not null default '',
  buyer_nip text not null,
  buyer_name text not null,
  buyer_address_line1 text not null default '',
  buyer_address_line2 text not null default '',
  buyer_email text not null default '',
  currency text not null default 'PLN',
  net_total numeric(12, 2) not null,
  vat_total numeric(12, 2) not null,
  gross_total numeric(12, 2) not null,
  payment_method text not null default 'card' check (payment_method in ('cash', 'card', 'transfer')),
  paid boolean not null default true,
  payment_due_date date,
  items jsonb not null default '[]'::jsonb,
  xml_content text not null,
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent', 'accepted', 'rejected')),
  ksef_session_ref text,
  ksef_invoice_ref text,
  ksef_number text,
  qr_url text,
  error_message text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  accepted_at timestamptz
);

create index if not exists ksef_invoices_created_idx on public.ksef_invoices (created_at desc);
create index if not exists ksef_invoices_order_idx on public.ksef_invoices (order_id) where order_id is not null;
create index if not exists ksef_invoices_status_idx on public.ksef_invoices (status);

alter table public.ksef_settings enable row level security;
alter table public.ksef_counters enable row level security;
alter table public.ksef_invoices enable row level security;

revoke all on public.ksef_settings from anon, authenticated;
revoke all on public.ksef_counters from anon, authenticated;
revoke all on public.ksef_invoices from anon, authenticated;

-- Atomic sequential invoice numbering compliant with Polish VAT Act (no gaps/duplicates on concurrent requests).
create or replace function public.next_ksef_invoice_number(p_prefix text, p_issue_date date)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_prefix text := upper(regexp_replace(coalesce(nullif(btrim(p_prefix), ''), 'FV'), '[^A-Z0-9_-]', '', 'g'));
  y integer := extract(year from p_issue_date)::integer;
  m integer := extract(month from p_issue_date)::integer;
  seq integer;
begin
  if clean_prefix = '' then
    clean_prefix := 'FV';
  end if;
  clean_prefix := left(clean_prefix, 12);

  insert into public.ksef_counters (prefix, year, month, last_number)
  values (clean_prefix, y, m, 1)
  on conflict (prefix, year, month)
  do update set last_number = public.ksef_counters.last_number + 1
  returning last_number into seq;

  return clean_prefix || '/' || y::text || '/' || lpad(m::text, 2, '0') || '/' || lpad(seq::text, 4, '0');
end;
$$;

revoke all on function public.next_ksef_invoice_number(text, date) from public, anon, authenticated;
grant execute on function public.next_ksef_invoice_number(text, date) to service_role;
