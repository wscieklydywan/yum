-- History and delivery counts of customer Web Push campaigns sent from /warsztat.
-- Server-only table (service role); RLS is enabled with no client policies.

create table if not exists public.customer_push_campaigns (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'custom' check (category in ('promo', 'news', 'wheel', 'club', 'custom')),
  title text not null,
  body text not null,
  url text not null default '/yummy-club',
  audience text not null default 'test' check (audience in ('all', 'club', 'test')),
  test_email text,
  targeted_count integer not null default 0,
  delivered_count integer not null default 0,
  expired_count integer not null default 0,
  failed_count integer not null default 0,
  sent_by uuid references auth.users (id) on delete set null,
  sent_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists customer_push_campaigns_created_idx
  on public.customer_push_campaigns (created_at desc);

alter table public.customer_push_campaigns enable row level security;
revoke all on public.customer_push_campaigns from anon, authenticated;
