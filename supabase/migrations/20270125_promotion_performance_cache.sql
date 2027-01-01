begin;

-- 1. Promotion results are cached until the data behind them changes (same counter as the analytics report).
--    Editing a promotion (name, hours, days) must also move it.
drop trigger if exists zz_analytics_version on public.promotions;
create trigger zz_analytics_version after insert or update or delete or truncate on public.promotions
  for each statement execute function private.bump_analytics_version();

-- 2. "Was this the customer's first order ever?" is answered in the database, so the app no longer pages
--    the whole order history into Node. Customer key: account id, else the last 9 digits of the phone.
create or replace function public.first_order_ids(p_from timestamptz)
returns table (id uuid)
language sql stable security definer set search_path = '' as $$
  with keyed as (
    select o.id, o.created_at,
      case
        when o.customer_id is not null then 'c:' || o.customer_id::text
        when length(regexp_replace(coalesce(o.phone, ''), '\D', '', 'g')) >= 9 then 'p:' || right(regexp_replace(o.phone, '\D', '', 'g'), 9)
      end as k
    from public.orders o
    where o.status <> 'cancelled'
  ),
  firsts as (
    select distinct on (k) keyed.id, keyed.created_at from keyed where k is not null order by k, keyed.created_at, keyed.id
  )
  select firsts.id from firsts where firsts.created_at >= p_from
$$;

revoke all on function public.first_order_ids(timestamptz) from public, anon, authenticated;
grant execute on function public.first_order_ids(timestamptz) to service_role;

commit;
