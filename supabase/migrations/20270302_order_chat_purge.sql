-- Po zamknięciu rozmowy (2 h po wydaniu/anulowaniu albo 24 h po złożeniu) usuwamy wszystko z nią związane:
-- wiadomości, znaczniki odczytu i blokady. Okno zamknięcia odpowiada chatClosesAt() w lib/order-chat.ts.

create or replace function private.purge_closed_order_chats()
returns void
language sql
security definer
set search_path = ''
as $$
  with chats as (
    select order_id from public.order_messages
    union
    select order_id from public.order_chat_reads
    union
    select order_id from public.order_chat_blocks
  ),
  closed as (
    select o.id
    from public.orders o
    join chats c on c.order_id = o.id
    where now() >= case
      when o.status = 'handed_off' and o.handed_off_at is not null then o.handed_off_at + interval '2 hours'
      when o.status = 'cancelled' and o.cancelled_at is not null then o.cancelled_at + interval '2 hours'
      else o.created_at + interval '24 hours'
    end
  ),
  purged_messages as (
    delete from public.order_messages where order_id in (select id from closed)
  ),
  purged_reads as (
    delete from public.order_chat_reads where order_id in (select id from closed)
  )
  delete from public.order_chat_blocks where order_id in (select id from closed);
$$;

revoke all on function private.purge_closed_order_chats() from public, anon, authenticated;

-- Sprzątanie przeniesione do crona: trigger przy każdej wiadomości robił zbędny DELETE.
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
  return null;
end;
$$;

revoke all on function private.order_message_signal() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'yummy_purge_closed_order_chats';
select cron.schedule('yummy_purge_closed_order_chats', '*/10 * * * *', 'select private.purge_closed_order_chats()');
