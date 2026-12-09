-- Optional monthly fixed costs (rent, salaries, power…). Used only to show "net profit" next to the
-- food/ads profit; the analytics report itself is unchanged. Read and written through the service role.
create table if not exists public.fixed_costs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  category text not null default 'other' check (category in ('salaries', 'rent', 'utilities', 'services', 'other')),
  monthly_amount numeric(12, 2) not null check (monthly_amount >= 0 and monthly_amount <= 10000000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.fixed_costs enable row level security;
revoke all on table public.fixed_costs from anon, authenticated;
