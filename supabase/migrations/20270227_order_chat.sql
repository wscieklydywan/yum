-- Czat do zamówienia: klient (Yummy Club) <-> bar od złożenia zamówienia, kierowca dołącza na czas swojego kursu.
-- Rozmowa zamyka się 2 h po wydaniu/anulowaniu (albo 24 h po złożeniu, gdyby zamówienie utknęło).
-- Odczyt i zapis wyłącznie przez API (service role); klienci słuchają tylko gołego sygnału "refresh" na prywatnych topicach.

create table if not exists public.order_messages (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  sender_id uuid references auth.users (id) on delete set null,
  sender_side text not null check (sender_side in ('customer', 'bar', 'driver')),
  sender_name text not null default '' check (char_length(sender_name) <= 60),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists order_messages_order_idx on public.order_messages (order_id, created_at);
create index if not exists order_messages_created_idx on public.order_messages (created_at);

create table if not exists public.order_chat_reads (
  order_id uuid not null references public.orders (id) on delete cascade,
  side text not null check (side in ('customer', 'bar', 'driver')),
  read_at timestamptz not null default now(),
  primary key (order_id, side)
);

alter table public.order_messages enable row level security;
alter table public.order_chat_reads enable row level security;
revoke all on public.order_messages from anon, authenticated;
revoke all on public.order_chat_reads from anon, authenticated;

-- Kto może słuchać sygnałów danej rozmowy.
create or replace function private.can_read_order_chat(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.orders o
    where o.id = p_order_id
      and (
        o.customer_id = (select auth.uid())
        or (select private.user_role()) = any (array['admin', 'szef', 'kelner'])
        or ((select private.user_role()) = 'kierowca' and o.driver_id = (select auth.uid()))
      )
  )
$$;

revoke all on function private.can_read_order_chat(uuid) from public, anon;
grant execute on function private.can_read_order_chat(uuid) to authenticated;

-- Nowa wiadomość: sygnał w rozmowie, u klienta i w panelach (badge). Przy okazji sprzątamy stare rozmowy (30 dni).
create or replace function private.order_message_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
begin
  begin
    perform realtime.send(jsonb_build_object('side', new.sender_side), 'refresh', 'order-chat:' || new.order_id::text, true);
    perform realtime.send(jsonb_build_object('table', 'order_messages'), 'refresh', 'workshop:chat', true);
    select customer_id into owner from public.orders where id = new.order_id;
    if owner is not null then
      perform realtime.send(jsonb_build_object('chat', true), 'chat', 'customer-orders:' || owner::text, true);
    end if;
  exception when others then
    null;
  end;
  delete from public.order_messages where created_at < now() - interval '30 days';
  return null;
end;
$$;

revoke all on function private.order_message_signal() from public, anon, authenticated;

drop trigger if exists order_messages_signal on public.order_messages;
create trigger order_messages_signal
  after insert on public.order_messages
  for each row execute function private.order_message_signal();

-- Przeczytanie przez drugą stronę też odświeża badge.
drop trigger if exists order_chat_reads_workshop_broadcast on public.order_chat_reads;
create trigger order_chat_reads_workshop_broadcast
  after insert or update on public.order_chat_reads
  for each statement execute function private.broadcast_workshop_refresh('workshop:chat');

drop policy if exists order_chat_signal_read on realtime.messages;
create policy order_chat_signal_read on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) ~ '^order-chat:[0-9a-f-]{36}$'
    and (select private.can_read_order_chat(substr((select realtime.topic()), 12)::uuid))
  );

drop policy if exists workshop_broadcast_read on realtime.messages;
create policy workshop_broadcast_read on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and (
      ((select realtime.topic()) = 'workshop:orders'
        and (select private.user_role()) = any (array['admin', 'szef', 'kuchnia', 'kelner']))
      or ((select realtime.topic()) = 'workshop:delivery'
        and (select private.user_role()) = 'kierowca')
      or ((select realtime.topic()) = any (array['workshop:menu', 'workshop:settings'])
        and (select private.user_role()) = any (array['admin', 'szef', 'kuchnia', 'kelner', 'kierowca']))
      or ((select realtime.topic()) = 'workshop:points'
        and (select private.user_role()) = any (array['admin', 'szef', 'kelner']))
      or ((select realtime.topic()) = 'workshop:reviews'
        and (select private.user_role()) = any (array['admin', 'szef']))
      or ((select realtime.topic()) = 'workshop:chat'
        and (select private.user_role()) = any (array['admin', 'szef', 'kelner', 'kierowca']))
    )
  );

-- Kierowca może zapisać telefon na powiadomienia o wiadomościach od klienta.
alter table public.push_subscriptions drop constraint if exists push_subscriptions_station_check;
alter table public.push_subscriptions add constraint push_subscriptions_station_check check (station in ('kitchen', 'cashier', 'driver'));
