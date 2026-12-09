-- Zgłoszenia problemów z zamówieniem ("Coś nie tak z zamówieniem?").
-- Zgłoszenie żyje 48 h; w tym czasie czat zamówienia zostaje otwarty i nie jest czyszczony.

create table if not exists public.order_complaints (
  order_id uuid primary key references public.orders (id) on delete cascade,
  customer_id uuid references auth.users (id) on delete set null,
  contact_name text not null default '' check (char_length(contact_name) <= 80),
  contact_phone text not null default '' check (char_length(contact_phone) <= 30),
  contact_email text not null default '' check (char_length(contact_email) <= 120),
  category text not null check (category in ('missing', 'wrong', 'quality', 'late', 'other')),
  body text not null check (char_length(btrim(body)) between 3 and 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  resolution text check (resolution in ('free_item', 'discount', 'points', 'reply', 'reject')),
  resolution_detail jsonb not null default '{}'::jsonb,
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours'
);

create index if not exists order_complaints_open_idx on public.order_complaints (expires_at) where status = 'open';

-- Dostęp wyłącznie przez API (klucz serwisowy) – bez polityk dla anon/authenticated.
alter table public.order_complaints enable row level security;
revoke all on public.order_complaints from anon, authenticated;

-- Typ wiadomości: zwykła, zgłoszenie klienta albo decyzja baru – czat rysuje je inaczej.
alter table public.order_messages add column if not exists kind text not null default 'text';
alter table public.order_messages drop constraint if exists order_messages_kind_check;
alter table public.order_messages add constraint order_messages_kind_check check (kind in ('text', 'complaint', 'resolution'));

-- Historia czatu znika 24 h po złożeniu zamówienia, chyba że trwa zgłoszenie (wtedy po jego wygaśnięciu).
create or replace function private.purge_closed_order_chats()
returns void
language sql
security definer
set search_path = ''
as $$
  with expired_complaints as (
    delete from public.order_complaints where expires_at <= now()
  ),
  stale as (
    select o.id
    from public.orders o
    where o.created_at <= now() - interval '24 hours'
      and o.created_at > now() - interval '30 days'
      and not exists (select 1 from public.order_complaints c where c.order_id = o.id and c.expires_at > now())
  ),
  purged_messages as (
    delete from public.order_messages where order_id in (select id from stale)
  ),
  purged_reads as (
    delete from public.order_chat_reads where order_id in (select id from stale)
  )
  delete from public.order_chat_blocks where order_id in (select id from stale);
$$;

revoke all on function private.purge_closed_order_chats() from public, anon, authenticated;

-- Raz na dobę w nocy (02:00 UTC = 03:00/04:00 w Warszawie), zamiast co 10 minut.
select cron.unschedule(jobid) from cron.job where jobname = 'yummy_purge_closed_order_chats';
select cron.schedule('yummy_purge_closed_order_chats', '0 2 * * *', 'select private.purge_closed_order_chats()');
