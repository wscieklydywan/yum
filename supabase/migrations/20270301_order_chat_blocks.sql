-- Blokada klienta w czacie zamówienia.
-- blocked_at: ręczna blokada przez bar/kierowcę, trwa do zamknięcia rozmowy (albo odblokowania).
-- muted_until: automatyczne wyciszenie antyspamowe; strikes wydłuża kolejne wyciszenia.
-- Odczyt i zapis wyłącznie przez API (service role).

create table if not exists public.order_chat_blocks (
  order_id uuid primary key references public.orders (id) on delete cascade,
  blocked_at timestamptz,
  blocked_by uuid references auth.users (id) on delete set null,
  blocked_by_side text check (blocked_by_side in ('bar', 'driver')),
  muted_until timestamptz,
  strikes integer not null default 0 check (strikes >= 0),
  updated_at timestamptz not null default now()
);

alter table public.order_chat_blocks enable row level security;
revoke all on public.order_chat_blocks from anon, authenticated;

-- Zmiana blokady odświeża rozmowę u wszystkich stron i badge w panelach.
create or replace function private.order_chat_block_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(new.order_id, old.order_id);
begin
  begin
    perform realtime.send(jsonb_build_object('block', true), 'refresh', 'order-chat:' || target::text, true);
    perform realtime.send(jsonb_build_object('table', 'order_chat_blocks'), 'refresh', 'workshop:chat', true);
  exception when others then
    null;
  end;
  return null;
end;
$$;

revoke all on function private.order_chat_block_signal() from public, anon, authenticated;

drop trigger if exists order_chat_blocks_signal on public.order_chat_blocks;
create trigger order_chat_blocks_signal
  after insert or update or delete on public.order_chat_blocks
  for each row execute function private.order_chat_block_signal();
