-- Zniżki pracownicze: kod wpisywany przy barze (warsztat) albo – gdy online = true – w koszyku na koncie przypisanego pracownika.
-- Dostęp tylko przez service role (API warsztatu i /api/orders); klienci nigdy nie czytają tej tabeli.
create table if not exists public.employee_discounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]{3,24}$'),
  user_id uuid references auth.users (id) on delete cascade,
  percent numeric(5, 2) not null check (percent > 0 and percent <= 100),
  online boolean not null default false,
  active boolean not null default true,
  note text not null default '' check (char_length(note) <= 120),
  uses_count integer not null default 0,
  last_used_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_discounts_online_needs_user check (not online or user_id is not null)
);

create index if not exists employee_discounts_user_idx on public.employee_discounts (user_id);

alter table public.employee_discounts enable row level security;
revoke all on public.employee_discounts from anon, authenticated;

-- Licznik użyć zwiększany atomowo po zapisaniu zamówienia.
create or replace function public.employee_discount_used(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.employee_discounts set uses_count = uses_count + 1, last_used_at = now() where id = p_id;
$$;

revoke all on function public.employee_discount_used(uuid) from public, anon, authenticated;
grant execute on function public.employee_discount_used(uuid) to service_role;
