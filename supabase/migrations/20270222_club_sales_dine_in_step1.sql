-- Step 1 of renaming dine-in orders from 'Stacjonarnie' to 'Na miejscu' (step 2: 20270223_dine_in_relabel.sql).
-- Both values are allowed here, so the code still running in production keeps working while the new code writes 'Na miejscu'.
-- Also: analytics_report reports Yummy Club sales (orders of members, profiles.role = 'klient') in summary and per channel.

alter table public.orders drop constraint if exists orders_type_check;
alter table public.orders add constraint orders_type_check check (type = any (array['Dostawa', 'Odbiór osobisty', 'Na miejscu', 'Stacjonarnie']));

CREATE OR REPLACE FUNCTION public.workshop_redeem_coupon(p_code text, p_type text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  coupon public.reward_redemptions%rowtype;
  customer_name text;
  order_number bigint;
begin
  if coalesce((select private.user_role()), '') not in ('admin', 'szef', 'kelner') then
    raise exception 'Brak uprawnień do realizacji kuponów.' using errcode = '42501';
  end if;
  if p_type not in ('Odbiór osobisty', 'Na miejscu', 'Stacjonarnie') then
    raise exception 'Nieprawidłowy typ zamówienia.' using errcode = '22023';
  end if;

  delete from public.reward_redemptions
  where code = upper(p_code) and expires_at > now()
  returning * into coupon;
  if not found then
    return null;
  end if;

  if coupon.discount_type is not null then
    return json_build_object('reward', coupon.reward, 'discountType', coupon.discount_type, 'discountValue', coupon.discount_value);
  end if;

  select coalesce(nullif(full_name, ''), split_part(email, '@', 1)) into customer_name
  from public.profiles where id = coupon.user_id;

  insert into public.orders (type, source, customer, phone, items, note, eta, subtotal, discount, delivery_fee, total, customer_id)
  values (
    p_type,
    'own',
    coalesce(customer_name, 'Klient Yummy Club'),
    '',
    case when jsonb_array_length(coupon.items) > 0 then coupon.items else jsonb_build_array(jsonb_build_object('name', coupon.reward, 'quantity', 1)) end,
    case when coupon.cost > 0
      then format('Kupon Yummy Club %s · %s (%s pkt)', coupon.code, coupon.reward, coupon.cost)
      else format('Kupon Yummy Club %s · %s', coupon.code, coupon.reward) end,
    case when p_type in ('Na miejscu', 'Stacjonarnie') then 'Na miejscu' else '15 min' end,
    0, 0, 0, 0,
    coupon.user_id
  )
  returning number into order_number;

  return json_build_object('orderNumber', order_number, 'reward', coupon.reward);
end;
$function$;

CREATE OR REPLACE FUNCTION public.analytics_report(p_days integer, p_now timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with bounds as (
    select ((p_now at time zone 'Europe/Warsaw')::date - (greatest(1, least(p_days, 365)) - 1)) as from_day,
      (p_now at time zone 'Europe/Warsaw')::date as to_day
  ),
  b as (select from_day, to_day, (from_day::timestamp at time zone 'Europe/Warsaw') as p_from, p_now as p_to from bounds),
  settings as (select coalesce((select food_cost_percent from public.restaurant_settings where id = 1), 30) / 100.0 as food_cost),
  costs as (select * from public.product_cost_table()),
  -- Lines saved before productId was stored (and some external ones) are matched to the menu by a unique product name.
  name_map as materialized (select lower(trim(name)) as n, min(id::text) as id from public.menu_products group by 1 having count(*) = 1),
  done_raw as (
    select o.id, o.created_at, o.source, o.type, o.subtotal, o.discount, o.delivery_fee, o.total, o.items, o.discount_breakdown,
      o.utm_source, o.utm_medium, o.utm_campaign, o.started_at, o.ready_at, o.handed_off_at, o.scheduled_for, o.eta,
      o.customer_id, exists (select 1 from public.profiles p where p.id = o.customer_id and p.role = 'klient') as club,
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
    select d.id as order_id, coalesce(i->>'productId', nm.id) as product_id, coalesce(i->>'name', '?') as name, nullif(i->>'options', '') as option_name,
      (i ? 'packaging') as is_packaging, i->>'packaging' as packaging_kind,
      greatest(coalesce((i->>'quantity')::numeric, 0) - case when jsonb_typeof(i->'refunded') = 'number' then (i->>'refunded')::numeric else 0 end, 0) as qty,
      coalesce((i->>'unitPrice')::numeric, 0) as price
    from done d
    cross join lateral jsonb_array_elements(d.items) i
    left join name_map nm on nm.n = lower(trim(i->>'name'))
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
  bill_packaging as (
    select i.bill_packaging as kind, i.name, (i.purchase_price / i.purchase_quantity) / (1 - i.waste_percent / 100) as unit_cost
    from public.cost_ingredients i where i.bill_packaging is not null
  ),
  -- Packaging with no purchase price entered is assumed to earn nothing (cost = price) and flagged as unknown.
  costed as (
    select p.*,
      case when p.is_packaging then p.gross
        else p.gross * coalesce(greatest(d.net - og.packaging, 0) / nullif(og.food, 0), 0) end as net,
      case
        when p.is_packaging then coalesce(p.qty * bp.unit_cost, p.gross)
        when p.has_recipe then p.qty * p.unit_cost
        -- Without a recipe: food-cost % of the higher of menu and paid price, so gratis lines still cost and paid add-ons count.
        else p.qty * greatest(p.menu_price, p.price) * (select food_cost from settings)
      end as cogs,
      case when p.is_packaging then bp.kind is not null else p.has_recipe end as known_cost
    from priced p join done d on d.id = p.order_id join order_gross og on og.order_id = p.order_id
    left join bill_packaging bp on p.is_packaging and bp.kind = p.packaging_kind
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
    select o.id, o.created_at, o.customer as name,
      greatest(o.subtotal - o.discount - rf.amount * case when o.subtotal > 0 then (o.subtotal - o.discount) / o.subtotal else 1 end, 0) as net,
      coalesce(o.customer_id::text, nullif(regexp_replace(coalesce(o.phone, ''), '\D', '', 'g'), '')) as ckey
    from public.orders o
    cross join b
    cross join lateral (
      select coalesce(sum(least((i->>'refunded')::numeric, coalesce((i->>'quantity')::numeric, 0)) * coalesce((i->>'unitPrice')::numeric, 0)), 0) as amount
      from jsonb_array_elements(o.items) i where jsonb_typeof(i->'refunded') = 'number'
    ) rf
    where o.status <> 'cancelled' and o.created_at < b.p_to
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
        'estimatedShare', (select coalesce(sum(gross) filter (where not known_cost) / nullif(sum(gross), 0), 0) from costed where not is_packaging),
        'clubOrders', count(*) filter (where d.club),
        'clubNet', coalesce(sum(d.net) filter (where d.club), 0),
        'clubDiscounts', coalesce(sum(d.discount) filter (where d.club), 0),
        'clubMembers', count(distinct d.customer_id) filter (where d.club)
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
          sum(d.discount) as discounts, sum(coalesce(oc.cogs, 0)) as cogs,
          count(*) filter (where d.club) as club_orders, coalesce(sum(d.net) filter (where d.club), 0) as club_net
        from done d left join order_cogs oc on oc.order_id = d.id group by 1, 2
      ) x
    ),
    'products', (
      select coalesce(jsonb_agg(x order by x.revenue desc), '[]') from (
        select c.product_id, min(c.name) as name, sum(c.qty) as qty, sum(c.net) as revenue, sum(c.gross) as gross, sum(c.cogs) as cogs, bool_and(c.has_recipe) as has_recipe
        from costed c where not c.is_packaging group by c.product_id, case when c.product_id is null then lower(c.name) end
      ) x
    ),
    'packaging', (
      select jsonb_build_object(
        'qty', coalesce(sum(qty), 0), 'revenue', coalesce(sum(net), 0), 'cogs', coalesce(sum(cogs), 0),
        'kinds', coalesce((
          select jsonb_agg(k order by k.revenue desc) from (
            select packaging_kind as kind, min(name) as name, sum(qty) as qty, sum(net) as revenue, sum(cogs) as cogs, bool_and(known_cost) as has_cost
            from costed where is_packaging group by packaging_kind
          ) k
        ), '[]')
      ) from costed where is_packaging
    ),
    'discountKinds', (
      select coalesce(jsonb_agg(x order by x.amount desc), '[]') from (
        select e->>'kind' as kind, e->>'label' as label, count(*) as uses, sum((e->>'amount')::numeric) as amount
        from done d, jsonb_array_elements(coalesce(d.discount_breakdown, '[]')) e group by 1, 2
        union all
        -- Older orders saved only the total discount, without what it was for; keep them so the list adds up.
        select 'unknown', 'Starsze zamówienia (bez opisu rabatu)', count(*), sum(d.discount - coalesce(bd.amount, 0))
        from done d
        left join lateral (select sum((e->>'amount')::numeric) as amount from jsonb_array_elements(coalesce(d.discount_breakdown, '[]')) e) bd on true
        where d.discount - coalesce(bd.amount, 0) > 0.005
        having count(*) > 0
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
$function$;
