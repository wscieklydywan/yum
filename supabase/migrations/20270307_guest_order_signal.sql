-- Guests (no account) get the same push signal as Yummy Club members instead of polling.
-- Topic `guest-order:<order uuid>` carries an empty "refresh" ping only: no status or content, so knowing
-- the topic reveals nothing. The client then refetches through its signed token, which is the real check.

create or replace function private.guest_order_ping(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.orders where id = p_order_id and customer_id is null) then
    perform realtime.send('{}'::jsonb, 'refresh', 'guest-order:' || p_order_id::text, true);
  end if;
exception when others then
  null;
end;
$$;

revoke all on function private.guest_order_ping(uuid) from public, anon, authenticated;

create or replace function private.notify_customer_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
    or new.status is distinct from old.status
    or new.out_for_delivery_at is distinct from old.out_for_delivery_at then
    begin
      if new.customer_id is not null then
        perform realtime.send(
          jsonb_build_object('status', new.status, 'in_delivery', new.out_for_delivery_at is not null),
          'status',
          'customer-orders:' || new.customer_id::text,
          true
        );
      elsif tg_op = 'UPDATE' then
        perform realtime.send('{}'::jsonb, 'refresh', 'guest-order:' || new.id::text, true);
      end if;
    exception when others then
      null;
    end;
  end if;
  return null;
end;
$$;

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
    else
      perform realtime.send('{}'::jsonb, 'refresh', 'guest-order:' || new.order_id::text, true);
    end if;
  exception when others then
    null;
  end;
  return null;
end;
$$;

-- Read receipts reach the guest only when the bar read it; the guest's own read needs no echo.
create or replace function private.order_chat_read_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform realtime.send(jsonb_build_object('read', new.side), 'refresh', 'order-chat:' || new.order_id::text, true);
    if new.side = 'staff' then
      perform private.guest_order_ping(new.order_id);
    end if;
  exception when others then
    null;
  end;
  return null;
end;
$$;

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
    perform private.guest_order_ping(target);
  exception when others then
    null;
  end;
  return null;
end;
$$;

revoke all on function private.notify_customer_order_status() from public, anon, authenticated;
revoke all on function private.order_message_signal() from public, anon, authenticated;
revoke all on function private.order_chat_read_signal() from public, anon, authenticated;
revoke all on function private.order_chat_block_signal() from public, anon, authenticated;

-- Anyone may listen on a guest topic: it only ever carries an empty ping.
drop policy if exists guest_order_signal_read on realtime.messages;
create policy guest_order_signal_read on realtime.messages
  for select to anon, authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) ~ '^guest-order:[0-9a-f-]{36}$'
  );
