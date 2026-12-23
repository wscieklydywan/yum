-- Stars spent as payment on non-cancelled orders, summed in the database instead of paging rows to the server.
create or replace function public.marketing_stars_payments(p_from timestamptz, p_to timestamptz)
returns table (points bigint, value numeric, orders bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(sum(points_used), 0)::bigint,
    round(coalesce(sum(points_discount), 0)::numeric, 2),
    count(*)::bigint
  from public.orders
  where points_used > 0
    and status <> 'cancelled'
    and created_at >= p_from
    and created_at < p_to;
$$;

revoke all on function public.marketing_stars_payments(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.marketing_stars_payments(timestamptz, timestamptz) to service_role;
