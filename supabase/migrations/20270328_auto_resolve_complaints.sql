-- Auto-close unanswered order complaints after 48h as resolved.
create or replace function private.auto_resolve_expired_complaints()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.order_complaints
  set
    status = 'resolved',
    resolution = coalesce(resolution, 'reply'),
    resolution_detail = case
      when resolution_detail is null then '{"autoClosed": true}'::jsonb
      else resolution_detail || '{"autoClosed": true}'::jsonb
    end,
    resolved_at = coalesce(resolved_at, expires_at)
  where status = 'open'
    and expires_at <= now();
$$;

revoke all on function private.auto_resolve_expired_complaints() from public, anon, authenticated;

create or replace function private.purge_closed_order_chats()
returns void
language sql
security definer
set search_path = ''
as $$
  with auto_resolved as (
    select private.auto_resolve_expired_complaints()
  ),
  expired_complaints as (
    delete from public.order_complaints where expires_at <= now() - interval '24 hours'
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

select cron.unschedule(jobid) from cron.job where jobname = 'yummy_auto_resolve_complaints';
select cron.schedule('yummy_auto_resolve_complaints', '0 * * * *', 'select private.auto_resolve_expired_complaints()');
