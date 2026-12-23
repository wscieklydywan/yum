-- Statystyki marketingu dla dowolnego przedziału [p_from, p_to) zamiast sztywnego "ten miesiąc / 30 dni".
-- Okres porównawczy (p_prev_from, p_prev_to) wylicza aplikacja: poprzedni miesiąc dla pełnych miesięcy,
-- w pozostałych przypadkach tyle samo dni bezpośrednio przed wybranym zakresem.

begin;

create or replace function public.wheel_spin_counts_range(p_from timestamptz, p_to timestamptz, p_prev_from timestamptz, p_prev_to timestamptz)
returns table (ref_id text, current_spins bigint, previous_spins bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    e.ref_id::text,
    count(*) filter (where e.created_at >= p_from and e.created_at < p_to) as current_spins,
    count(*) filter (where e.created_at >= p_prev_from and e.created_at < p_prev_to) as previous_spins
  from public.marketing_events e
  where e.source = 'wheel' and e.created_at >= least(p_from, p_prev_from) and e.created_at < greatest(p_to, p_prev_to)
  group by e.ref_id;
$$;

create or replace function public.marketing_kpis_range(p_from timestamptz, p_to timestamptz, p_prev_from timestamptz, p_prev_to timestamptz, p_now timestamptz default now())
returns jsonb
language sql
stable
security definer
set search_path = public
as $fn$
with b as (
  select
    p_from as m_start, p_to as m_end, p_prev_from as p_start, p_prev_to as p_end,
    p_now - interval '30 days' as a_from,
    p_now - interval '60 days' as a_prev,
    p_now - interval '90 days' as r_from
),
o as (
  select o.customer_id, o.total, o.discount, o.club_savings, o.created_at, coalesce(o.source, 'own') as source
  from orders o, b
  where o.created_at >= least(b.p_start, b.m_start) and o.created_at < greatest(b.p_end, b.m_end) and o.status <> 'cancelled'
),
act as (
  select t.user_id as id, t.created_at from point_transactions t, b where t.created_at >= b.a_prev and t.kind <> 'staff'
  union all
  select o.customer_id, o.created_at from orders o, b where o.customer_id is not null and o.created_at >= b.a_prev and o.status <> 'cancelled'
),
cur as (select o.* from o, b where o.created_at >= b.m_start and o.created_at < b.m_end),
prev as (select o.* from o, b where o.created_at >= b.p_start and o.created_at < b.p_end),
cur_c as (select customer_id, count(*) n from cur where customer_id is not null group by 1),
prev_c as (select customer_id, count(*) n from prev where customer_id is not null group by 1),
ev as (
  select e.source, e.amount, e.created_at from marketing_events e, b
  where e.created_at >= least(b.p_start, b.m_start) and e.created_at < greatest(b.p_end, b.m_end) and e.source in ('wheel', 'reward')
),
lc as (select public.club_lifecycle(p_now) as j),
members as (select p.id, p.created_at from profiles p where p.role = 'klient')
select jsonb_build_object(
  'period', (select jsonb_build_object('from', m_start, 'to', m_end, 'previousFrom', p_start, 'previousTo', p_end) from b),
  'sales', jsonb_build_object(
    'revenue', (select coalesce(sum(total), 0) from cur),
    'previous', (select coalesce(sum(total), 0) from prev),
    'orders', (select count(*) from cur),
    'previousOrders', (select count(*) from prev),
    'days', (select count(distinct (created_at at time zone 'Europe/Warsaw')::date) from cur),
    'channels', coalesce((
      select jsonb_agg(jsonb_build_object('source', source, 'orders', n, 'revenue', r) order by r desc)
      from (select source, count(*) n, sum(total) r from cur group by source) c
    ), '[]'::jsonb)
  ),
  'revenue', jsonb_build_object(
    'value', (select coalesce(sum(total), 0) from cur where customer_id is not null),
    'previous', (select coalesce(sum(total), 0) from prev where customer_id is not null),
    'orders', (select count(*) from cur where customer_id is not null),
    'previousOrders', (select count(*) from prev where customer_id is not null),
    'savings', (select coalesce(sum(club_savings), 0) from cur where customer_id is not null),
    'allOrders', (select count(*) from cur),
    'allRevenue', (select coalesce(sum(total), 0) from cur)
  ),
  'active', jsonb_build_object(
    'value', (select (j->>'active')::int from lc),
    'previous', (select count(distinct id) from act, b where created_at >= b.a_prev and created_at < b.a_from),
    'total', (select count(*) from members),
    'newMembers', (select count(*) from members, b where created_at >= b.m_start and created_at < b.m_end),
    'buyers', (select count(*) from cur_c)
  ),
  'repeat', jsonb_build_object(
    'customers', (select count(*) from cur_c),
    'repeatCustomers', (select count(*) from cur_c where n > 1),
    'previousCustomers', (select count(*) from prev_c),
    'previousRepeat', (select count(*) from prev_c where n > 1)
  ),
  'cost', jsonb_build_object(
    'discounts', (select coalesce(sum(discount), 0) from cur),
    'clubDiscounts', (select coalesce(sum(club_savings), 0) from cur),
    'wheel', (select coalesce(sum(amount), 0) from ev, b where source = 'wheel' and created_at >= b.m_start and created_at < b.m_end),
    'rewards', (select coalesce(sum(amount), 0) from ev, b where source = 'reward' and created_at >= b.m_start and created_at < b.m_end),
    'previous', (select coalesce(sum(discount), 0) from prev)
      + (select coalesce(sum(amount), 0) from ev, b where created_at >= b.p_start and created_at < b.p_end)
  ),
  'lifecycle', (select j from lc)
);
$fn$;

create or replace function public.marketing_stats_range(p_silver integer, p_gold integer, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
with b as (
  select p_from as f, p_to as t,
    (p_from at time zone 'Europe/Warsaw')::date as d_from,
    ((p_to at time zone 'Europe/Warsaw') - interval '1 microsecond')::date as d_last
),
days as (select g::date as d from b, generate_series(b.d_from, b.d_last, interval '1 day') g),
ev as (
  select (t.created_at at time zone 'Europe/Warsaw')::date as d, t.user_id as id
  from point_transactions t, b where t.created_at >= b.f and t.created_at < b.t and t.kind <> 'staff' and t.amount > 0
  union
  select (o.created_at at time zone 'Europe/Warsaw')::date, o.customer_id
  from orders o, b where o.created_at >= b.f and o.created_at < b.t and o.status <> 'cancelled' and o.customer_id is not null
),
ev_day as (select d, count(*) as n from ev group by d),
ord as (
  select (o.created_at at time zone 'Europe/Warsaw')::date as d, o.customer_id, o.total, o.discount
  from orders o, b where o.created_at >= b.f and o.created_at < b.t and o.status <> 'cancelled'
),
od as (
  select d,
    count(*) filter (where customer_id is not null) as club,
    count(*) as total_orders,
    coalesce(sum(total) filter (where customer_id is not null), 0) as revenue
  from ord group by 1
),
mev as (
  select (e.created_at at time zone 'Europe/Warsaw')::date as d, e.source, e.amount, e.ref_id::text as ref_id
  from marketing_events e, b where e.created_at >= b.f and e.created_at < b.t and e.source in ('wheel', 'reward')
),
newm as (
  select (p.created_at at time zone 'Europe/Warsaw')::date as d
  from profiles p, b where p.role = 'klient' and p.created_at >= b.f and p.created_at < b.t
),
weeks as (
  select greatest(w::date, b.d_from) as w_from, least((w + interval '6 days')::date, b.d_last) as w_to
  from b, generate_series(date_trunc('week', b.d_from::timestamp), b.d_last::timestamp, interval '1 week') w
),
week_rows as (
  select w.w_from, w.w_to,
    (select count(*) from ord where d between w.w_from and w.w_to) as orders,
    (select coalesce(sum(total), 0) from ord where d between w.w_from and w.w_to) as revenue,
    (select count(*) from ord where customer_id is not null and d between w.w_from and w.w_to) as club_orders,
    (select coalesce(sum(discount), 0) from ord where d between w.w_from and w.w_to) as discounts,
    (select coalesce(sum(amount), 0) from mev where source = 'reward' and d between w.w_from and w.w_to) as rewards,
    (select count(distinct id) from ev where d between w.w_from and w.w_to) as customers,
    (select count(*) from newm where d between w.w_from and w.w_to) as new_members,
    (select coalesce(jsonb_object_agg(ref_id, n), '{}'::jsonb) from (
      select ref_id, count(*) as n from mev where source = 'wheel' and d between w.w_from and w.w_to group by ref_id
    ) s) as wheel_spins
  from weeks w
),
tx as (select t.amount, t.kind from point_transactions t, b where t.created_at >= b.f and t.created_at < b.t and t.kind <> 'staff'),
top as (
  select r.reward as name, count(*) as n, coalesce(sum(r.cost), 0) as stars
  from reward_redemptions r, b where r.created_at >= b.f and r.created_at < b.t
  group by r.reward order by n desc, name limit 5
)
select jsonb_build_object(
  'activity', coalesce((
    select jsonb_agg(jsonb_build_object(
      'date', days.d,
      'customers', coalesce(ev_day.n, 0),
      'orders', coalesce(od.club, 0),
      'allOrders', coalesce(od.total_orders, 0),
      'revenue', coalesce(od.revenue, 0)
    ) order by days.d)
    from days left join ev_day on ev_day.d = days.d left join od on od.d = days.d
  ), '[]'::jsonb),
  'weeks', coalesce((
    select jsonb_agg(jsonb_build_object(
      'from', w_from, 'to', w_to, 'orders', orders, 'revenue', revenue, 'clubOrders', club_orders,
      'discounts', discounts, 'rewards', rewards, 'customers', customers, 'newMembers', new_members, 'wheelSpins', wheel_spins
    ) order by w_from)
    from week_rows
  ), '[]'::jsonb),
  'tiers', (
    select jsonb_build_object(
      'gold', count(*) filter (where coalesce(status_points, 0) >= p_gold),
      'silver', count(*) filter (where coalesce(status_points, 0) >= p_silver and coalesce(status_points, 0) < p_gold),
      'fan', count(*) filter (where coalesce(status_points, 0) < p_silver),
      'balance', coalesce(sum(points), 0)
    )
    from profiles where role = 'klient'
  ),
  'stars', jsonb_build_object(
    'earned', (select coalesce(sum(amount), 0) from tx where amount > 0 and kind <> 'refund'),
    'redeemed', (select coalesce(-sum(amount), 0) from tx where amount < 0 and kind in ('redeem', 'spin_cost'))
  ),
  'claimedRewards', (select count(*) from reward_redemptions r, b where r.created_at >= b.f and r.created_at < b.t),
  'claimedCodes', (select count(*) from promo_code_uses u, b where u.created_at >= b.f and u.created_at < b.t),
  'topRewards', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'count', n, 'stars', stars) order by n desc, name) from top), '[]'::jsonb)
);
$$;

revoke all on function public.wheel_spin_counts_range(timestamptz, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.marketing_kpis_range(timestamptz, timestamptz, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.marketing_stats_range(integer, integer, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.wheel_spin_counts_range(timestamptz, timestamptz, timestamptz, timestamptz) to service_role;
grant execute on function public.marketing_kpis_range(timestamptz, timestamptz, timestamptz, timestamptz, timestamptz) to service_role;
grant execute on function public.marketing_stats_range(integer, integer, timestamptz, timestamptz) to service_role;

commit;
