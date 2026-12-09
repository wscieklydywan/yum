begin;

-- Accuracy and consistency fixes for the profit / marketing analytics. Only functions change; no data is touched.
--  * variant recipes match even when the order line carries extra modifiers ("Single, + bekon")
--  * discounts are spread over the order's products, so product profit is after discounts
--  * packaging sold on the bill (box, bag) is counted at cost = its price, never twice with a recipe
--  * items without a recipe (also free / set items) are estimated from the menu price, not the 0 zł line
--  * ad spend uses whole calendar days, including today, and only the real daily spend (never the budget)
--  * one shared definition of active / at-risk / dormant club members for the dashboard and the analysis

create or replace function public.club_lifecycle(p_now timestamptz default now())
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with m as (
    select p.id, p.created_at, greatest(
      (select t.created_at from public.point_transactions t where t.user_id = p.id and t.kind <> 'staff' order by t.created_at desc limit 1),
      (select o.created_at from public.orders o where o.customer_id = p.id and o.status <> 'cancelled' order by o.created_at desc limit 1)
    ) as last_at
    from public.profiles p where p.role = 'klient'
  )
  select jsonb_build_object(
    'active', count(*) filter (where last_at >= p_now - interval '30 days'),
    'atRisk', count(*) filter (where last_at < p_now - interval '30 days' and last_at >= p_now - interval '90 days'),
    'dormant', count(*) filter (where last_at < p_now - interval '90 days'),
    'newInactive', count(*) filter (where last_at is null),
    'total', count(*),
    'since', min(created_at)
  ) from m
$$;

drop function if exists public.analytics_report(timestamptz, timestamptz);
drop function if exists public.analytics_report(integer, timestamptz);
drop function if exists public.product_cost_table();

create function public.product_cost_table()
returns table (product_id text, variant_id text, variant_name text, price numeric, active boolean, cost numeric, has_recipe boolean)
language sql stable security definer set search_path = ''
as $$
  with line_cost as (
    select r.product_id, r.variant_id,
      sum(r.quantity * (i.purchase_price / i.purchase_quantity) / (1 - i.waste_percent / 100)) as cost
    from public.product_recipes r join public.cost_ingredients i on i.id = r.ingredient_id
    group by r.product_id, r.variant_id
  ),
  base as (select lc.product_id, lc.cost from line_cost lc where lc.variant_id is null)
  select p.id, null::text, null::text, p.price, true, b.cost, b.cost is not null
  from public.menu_products p left join base b on b.product_id = p.id
  union all
  select v.product_id, v.id, v.name, v.price, coalesce(v.active, true), coalesce(vc.cost, b.cost), coalesce(vc.cost, b.cost) is not null
  from public.menu_product_variants v
  left join line_cost vc on vc.product_id = v.product_id and vc.variant_id = v.id
  left join base b on b.product_id = v.product_id
$$;

create function public.analytics_report(p_days integer, p_now timestamptz default now())
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with bounds as (
    select ((p_now at time zone 'Europe/Warsaw')::date - (greatest(1, least(p_days, 365)) - 1)) as from_day,
      (p_now at time zone 'Europe/Warsaw')::date as to_day
  ),
  b as (select from_day, to_day, (from_day::timestamp at time zone 'Europe/Warsaw') as p_from, p_now as p_to from bounds),
  settings as (select coalesce((select food_cost_percent from public.restaurant_settings where id = 1), 30) / 100.0 as food_cost),
  costs as (select * from public.product_cost_table()),
  done_raw as (
    select o.id, o.created_at, o.source, o.type, o.subtotal, o.discount, o.delivery_fee, o.total, o.items, o.discount_breakdown,
      o.utm_source, o.utm_medium, o.utm_campaign, o.started_at, o.ready_at, o.handed_off_at, o.scheduled_for, o.eta,
      (select coalesce(sum(least((i->>'refunded')::numeric, coalesce((i->>'quantity')::numeric, 0)) * coalesce((i->>'unitPrice')::numeric, 0)), 0)
        from jsonb_array_elements(o.items) i
        where jsonb_typeof(i->'refunded') = 'number'
      ) as refunds
    from public.orders o, b
    where o.status = 'handed_off' and o.created_at >= b.p_from and o.created_at < b.p_to
  ),
  -- Refunded items (also ones cancelled after the receipt) stay in the subtotal, so the refund minus its share of the discount is taken off here.
  done as (
    select r.*, greatest(r.subtotal - r.discount - r.refunds * case when r.subtotal > 0 then (r.subtotal - r.discount) / r.subtotal else 1 end, 0) as net
    from done_raw r
  ),
  lines as (
    select d.id as order_id, i->>'productId' as product_id, coalesce(i->>'name', '?') as name, nullif(i->>'options', '') as option_name,
      (i ? 'packaging') as is_packaging,
      greatest(coalesce((i->>'quantity')::numeric, 0) - case when jsonb_typeof(i->'refunded') = 'number' then (i->>'refunded')::numeric else 0 end, 0) as qty,
      coalesce((i->>'unitPrice')::numeric, 0) as price
    from done d, jsonb_array_elements(d.items) i
    where coalesce(case when jsonb_typeof(i->'cancelled') = 'boolean' then (i->>'cancelled')::boolean end, false) = false
  ),
  priced as (
    select l.*, l.qty * l.price as gross,
      coalesce(vc.cost, bc.cost) as unit_cost,
      coalesce(vc.has_recipe, bc.has_recipe, false) as has_recipe,
      coalesce(nullif(vc.price, 0), nullif(bc.price, 0), l.price) as menu_price
    from lines l
    left join costs bc on bc.product_id = l.product_id and bc.variant_id is null
    left join lateral (
      select c.cost, c.has_recipe, c.price from costs c
      where c.product_id = l.product_id and c.variant_id is not null
        and lower(trim(c.variant_name)) in (select lower(trim(x)) from unnest(string_to_array(coalesce(l.option_name, ''), ',')) x)
      limit 1
    ) vc on true
  ),
  order_gross as (
    select order_id, sum(gross) filter (where not is_packaging) as food, coalesce(sum(gross) filter (where is_packaging), 0) as packaging
    from priced group by order_id
  ),
  costed as (
    select p.*,
      case when p.is_packaging then p.gross
        else p.gross * coalesce(greatest(d.net - og.packaging, 0) / nullif(og.food, 0), 0) end as net,
      case
        when p.is_packaging then p.gross
        when p.has_recipe then p.qty * p.unit_cost
        else p.qty * p.menu_price * (select food_cost from settings)
      end as cogs,
      (p.is_packaging or p.has_recipe) as known_cost
    from priced p join done d on d.id = p.order_id join order_gross og on og.order_id = p.order_id
  ),
  order_cogs as (select order_id, sum(cogs) as cogs from costed group by order_id),
  spend_days as (
    select s.campaign_id, s.spent_on, s.amount, s.impressions, s.clicks, s.platform_conversions
    from public.ad_spend s, b where s.spent_on between b.from_day and b.to_day
  ),
  spend as (
    select campaign_id, sum(amount) as amount, sum(impressions) as impressions, sum(clicks) as clicks, sum(platform_conversions) as conversions
    from spend_days group by campaign_id
  ),
  customer_key as (
    select o.id, o.created_at, o.subtotal - o.discount as net, o.customer as name,
      coalesce(o.customer_id::text, nullif(regexp_replace(coalesce(o.phone, ''), '\D', '', 'g'), '')) as ckey
    from public.orders o, b where o.status <> 'cancelled' and o.created_at < b.p_to
  ),
  customers as (
    select ckey, count(*) as lifetime_orders, min(created_at) as first_at, max(created_at) as last_at,
      count(*) filter (where created_at >= (select p_from from b)) as period_orders,
      sum(net) filter (where created_at >= (select p_from from b)) as period_net,
      sum(net) as lifetime_net
    from customer_key where ckey is not null group by ckey
  ),
  ops as (
    select d.*,
      extract(epoch from (d.ready_at - d.started_at)) / 60 as prep_min,
      coalesce(d.scheduled_for, d.created_at + make_interval(mins => case when d.eta like '30%' then 45 else 15 end)) as promised,
      case when d.type = 'Dostawa' then d.handed_off_at else d.ready_at end as fulfilled_at
    from done d
  ),
  cancelled as (select o.* from public.orders o, b where o.status = 'cancelled' and o.created_at >= b.p_from and o.created_at < b.p_to)
  select jsonb_build_object(
    'range', (select jsonb_build_object('fromDay', from_day, 'toDay', to_day, 'days', to_day - from_day + 1) from b),
    'summary', (
      select jsonb_build_object(
        'orders', count(*),
        'gross', coalesce(sum(d.subtotal), 0),
        'discounts', coalesce(sum(d.discount), 0),
        'refunds', coalesce(sum(d.subtotal - d.discount - d.net), 0),
        'net', coalesce(sum(d.net), 0),
        'deliveryFees', coalesce(sum(d.delivery_fee), 0),
        'cogs', coalesce(sum(oc.cogs), 0),
        'adSpend', (select coalesce(sum(amount), 0) from spend),
        'avgBasket', coalesce(avg(d.net), 0),
        'cancelled', (select count(*) from cancelled),
        'cancelledValue', (select coalesce(sum(total), 0) from cancelled),
        'estimatedShare', (select coalesce(sum(gross) filter (where not known_cost) / nullif(sum(gross), 0), 0) from costed)
      ) from done d left join order_cogs oc on oc.order_id = d.id
    ),
    'daily', (
      select coalesce(jsonb_agg(x order by x.day), '[]') from (
        select to_char(d.created_at at time zone 'Europe/Warsaw', 'YYYY-MM-DD') as day, count(*) as orders,
          sum(d.net) as net, sum(d.discount) as discounts, sum(coalesce(oc.cogs, 0)) as cogs
        from done d left join order_cogs oc on oc.order_id = d.id group by 1
      ) x
    ),
    'channels', (
      select coalesce(jsonb_agg(x order by x.net desc), '[]') from (
        select coalesce(d.source, 'own') as source, d.type, count(*) as orders, sum(d.net) as net,
          sum(d.discount) as discounts, sum(coalesce(oc.cogs, 0)) as cogs
        from done d left join order_cogs oc on oc.order_id = d.id group by 1, 2
      ) x
    ),
    'products', (
      select coalesce(jsonb_agg(x order by x.revenue desc), '[]') from (
        select c.product_id, min(c.name) as name, sum(c.qty) as qty, sum(c.net) as revenue, sum(c.gross) as gross, sum(c.cogs) as cogs, bool_and(c.has_recipe) as has_recipe
        from costed c where not c.is_packaging group by c.product_id, case when c.product_id is null then lower(c.name) end
      ) x
    ),
    'packaging', (select jsonb_build_object('qty', coalesce(sum(qty), 0), 'revenue', coalesce(sum(net), 0), 'cogs', coalesce(sum(cogs), 0)) from costed where is_packaging),
    'discountKinds', (
      select coalesce(jsonb_agg(x order by x.amount desc), '[]') from (
        select e->>'kind' as kind, e->>'label' as label, count(*) as uses, sum((e->>'amount')::numeric) as amount
        from done d, jsonb_array_elements(coalesce(d.discount_breakdown, '[]')) e group by 1, 2
      ) x
    ),
    'campaigns', (
      select coalesce(jsonb_agg(x order by x.spend desc), '[]') from (
        select c.id, c.platform, c.name, c.utm_campaign, c.status, c.budget, c.starts_on, c.ends_on,
          coalesce(s.amount, 0) as spend, s.impressions, s.clicks, s.conversions,
          count(d.id) as orders, coalesce(sum(d.net), 0) as revenue,
          coalesce(sum(oc.cogs), 0) as cogs,
          count(distinct ck.ckey) filter (where cu.first_at = ck.created_at) as new_customers
        from public.ad_campaigns c
        left join spend s on s.campaign_id = c.id
        left join done d on lower(d.utm_campaign) = lower(c.utm_campaign)
        left join order_cogs oc on oc.order_id = d.id
        left join customer_key ck on ck.id = d.id
        left join customers cu on cu.ckey = ck.ckey
        group by c.id, s.amount, s.impressions, s.clicks, s.conversions
      ) x
    ),
    'utmSources', (
      select coalesce(jsonb_agg(x order by x.orders desc), '[]') from (
        select coalesce(lower(d.utm_source), '(brak UTM)') as source, coalesce(lower(d.utm_medium), '-') as medium,
          count(*) as orders, sum(d.net) as revenue
        from done d group by 1, 2
      ) x
    ),
    'club', public.club_lifecycle(p_now),
    'customers', (
      select jsonb_build_object(
        'active', count(*) filter (where period_orders > 0),
        'new', count(*) filter (where first_at >= (select p_from from b)),
        'returning', count(*) filter (where period_orders > 0 and first_at < (select p_from from b)),
        'repeatInPeriod', count(*) filter (where period_orders >= 2),
        'avgOrdersPerCustomer', coalesce(avg(period_orders) filter (where period_orders > 0), 0),
        'avgBasket', coalesce(sum(period_net) / nullif(sum(period_orders), 0), 0),
        'avgDaysBetween', coalesce(avg(extract(epoch from (last_at - first_at)) / 86400 / (lifetime_orders - 1)) filter (where lifetime_orders >= 2), 0),
        'total', count(*),
        'segments', jsonb_build_object(
          'vip', count(*) filter (where lifetime_orders >= 5 and last_at >= p_now - interval '30 days'),
          'regular', count(*) filter (where lifetime_orders between 2 and 4 and last_at >= p_now - interval '30 days'),
          'oneTime', count(*) filter (where lifetime_orders = 1 and last_at >= p_now - interval '30 days'),
          'atRisk', count(*) filter (where last_at < p_now - interval '30 days' and last_at >= p_now - interval '90 days'),
          'lost', count(*) filter (where last_at < p_now - interval '90 days')
        ),
        'top', (
          select coalesce(jsonb_agg(t), '[]') from (
            select cu.ckey, cu.lifetime_orders, cu.period_orders, cu.period_net, cu.lifetime_net, cu.first_at, cu.last_at,
              coalesce(pr.full_name, (select ck.name from customer_key ck where ck.ckey = cu.ckey order by ck.created_at desc limit 1)) as name
            from customers cu left join public.profiles pr on pr.id::text = cu.ckey
            where cu.period_orders > 0 order by cu.period_net desc nulls last limit 10
          ) t
        )
      ) from customers
    ),
    'operations', (
      select jsonb_build_object(
        'timed', count(*) filter (where prep_min between 0 and 180),
        'avgPrep', coalesce(avg(prep_min) filter (where prep_min between 0 and 180), 0),
        'p90Prep', coalesce(percentile_cont(0.9) within group (order by prep_min) filter (where prep_min between 0 and 180), 0),
        'late', count(*) filter (where fulfilled_at > promised + interval '5 minutes'),
        'checked', count(*) filter (where fulfilled_at is not null),
        'avgLateMinutes', coalesce(avg(extract(epoch from (fulfilled_at - promised)) / 60) filter (where fulfilled_at > promised + interval '5 minutes'), 0),
        'byType', (
          select coalesce(jsonb_agg(t), '[]') from (
            select type, count(*) as orders, avg(prep_min) filter (where prep_min between 0 and 180) as avg_prep,
              count(*) filter (where fulfilled_at > promised + interval '5 minutes') as late
            from ops group by type
          ) t
        ),
        'byHour', (
          select coalesce(jsonb_agg(t order by t.hour), '[]') from (
            select extract(hour from created_at at time zone 'Europe/Warsaw')::int as hour, count(*) as orders,
              avg(prep_min) filter (where prep_min between 0 and 180) as avg_prep,
              count(*) filter (where fulfilled_at > promised + interval '5 minutes') as late
            from ops group by 1
          ) t
        ),
        'cancelReasons', (
          select coalesce(jsonb_agg(t order by t.count desc), '[]') from (
            select coalesce(nullif(cancel_reason, ''), 'Nie podano powodu') as reason, coalesce(cancelled_from, '-') as stage,
              coalesce(cancelled_by, 'nieznane') as who, count(*) as count, sum(total) as value
            from cancelled group by 1, 2, 3
          ) t
        )
      ) from ops
    )
  )
$$;

create index if not exists orders_handed_off_created_idx on public.orders (created_at) where status = 'handed_off';
create index if not exists ad_spend_spent_on_idx on public.ad_spend (spent_on);

revoke all on function public.club_lifecycle(timestamptz) from public, anon, authenticated;
revoke all on function public.product_cost_table() from public, anon, authenticated;
revoke all on function public.analytics_report(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.club_lifecycle(timestamptz) to service_role;
grant execute on function public.product_cost_table() to service_role;
grant execute on function public.analytics_report(integer, timestamptz) to service_role;

CREATE OR REPLACE FUNCTION public.marketing_kpis(p_now timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
with b0 as (
  select
    (date_trunc('month', p_now at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw') as m_start,
    ((date_trunc('month', p_now at time zone 'Europe/Warsaw') - interval '1 month') at time zone 'Europe/Warsaw') as p_start,
    p_now - interval '30 days' as a_from,
    p_now - interval '60 days' as a_prev,
    p_now - interval '90 days' as r_from
),
b as (select *, least(p_start + (p_now - m_start), m_start) as p_end from b0),
o as (
  select o.customer_id, o.total, o.discount, o.club_savings, o.created_at, coalesce(o.source, 'own') as source
  from orders o, b
  where o.created_at >= least(b.p_start, b.r_from) and o.status <> 'cancelled'
),
act as (
  select t.user_id as id, t.created_at from point_transactions t, b where t.created_at >= b.r_from and t.kind <> 'staff'
  union all
  select o.customer_id, o.created_at from o, b where o.customer_id is not null and o.created_at >= b.r_from
),
seen as (select id, max(created_at) as last_at from act group by id),
cur as (select o.* from o, b where o.created_at >= b.m_start),
prev as (select o.* from o, b where o.created_at >= b.p_start and o.created_at < b.p_end),
cur_c as (select customer_id, count(*) n from cur where customer_id is not null group by 1),
prev_c as (select customer_id, count(*) n from prev where customer_id is not null group by 1),
ev as (
  select e.source, e.amount, e.created_at from marketing_events e, b
  where e.created_at >= b.p_start and e.source in ('wheel', 'reward')
),
lc as (select public.club_lifecycle(p_now) as j),
members as (
  select p.id, p.created_at, s.last_at
  from profiles p left join seen s on s.id = p.id
  where p.role = 'klient'
)
select jsonb_build_object(
  'period', (select jsonb_build_object('from', m_start, 'previousFrom', p_start, 'previousTo', p_end) from b),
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
    'newMembers', (select count(*) from members, b where created_at >= b.m_start),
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
    'wheel', (select coalesce(sum(amount), 0) from ev, b where source = 'wheel' and created_at >= b.m_start),
    'rewards', (select coalesce(sum(amount), 0) from ev, b where source = 'reward' and created_at >= b.m_start),
    'previous', (select coalesce(sum(discount), 0) from prev)
      + (select coalesce(sum(amount), 0) from ev, b where created_at < b.p_end)
  ),
  'lifecycle', (select j from lc)
);
$fn$
;

commit;
