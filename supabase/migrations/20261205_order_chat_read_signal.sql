-- Read receipts: tell the open conversation that the other side has read it, so "Przeczytane"
-- appears immediately instead of after the next message.
create or replace function private.order_chat_read_signal()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  begin
    perform realtime.send(jsonb_build_object('read', new.side), 'refresh', 'order-chat:' || new.order_id::text, true);
  exception when others then
    null;
  end;
  return null;
end;
$$;

drop trigger if exists order_chat_reads_signal on public.order_chat_reads;
create trigger order_chat_reads_signal
  after insert or update on public.order_chat_reads
  for each row execute function private.order_chat_read_signal();
