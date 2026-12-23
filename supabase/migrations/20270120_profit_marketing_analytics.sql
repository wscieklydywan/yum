-- Additive only: new tables and nullable columns for product costing, ad campaigns, UTM attribution and analytics.
-- Nothing existing is dropped, renamed or rewritten; prices and promotions are not touched.

create table if not exists public.cost_ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  kind text not null default 'ingredient' check (kind in ('ingredient', 'packaging')),
  unit text not null default 'g' check (unit in ('g', 'ml', 'szt')),
  purchase_price numeric(10,2) not null check (purchase_price >= 0),
  purchase_quantity numeric(12,3) not null check (purchase_quantity > 0),
  waste_percent numeric(5,2) not null default 0 check (waste_percent >= 0 and waste_percent < 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_recipes (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.menu_products(id) on delete cascade,
  variant_id text references public.menu_product_variants(id) on delete cascade,
  ingredient_id uuid not null references public.cost_ingredients(id) on delete restrict,
  quantity numeric(12,3) not null check (quantity > 0),
  created_at timestamptz not null default now()
);
create unique index if not exists product_recipes_line_key on public.product_recipes (product_id, coalesce(variant_id, ''), ingredient_id);
create index if not exists product_recipes_product_idx on public.product_recipes (product_id);

create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('meta', 'google', 'tiktok', 'other')),
  name text not null check (char_length(name) between 1 and 120),
  utm_campaign text not null check (utm_campaign ~ '^[a-z0-9_\-]{1,80}$'),
  status text not null default 'active' check (status in ('planned', 'active', 'paused', 'ended')),
  budget numeric(10,2) check (budget is null or budget >= 0),
  starts_on date,
  ends_on date,
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create unique index if not exists ad_campaigns_utm_key on public.ad_campaigns (lower(utm_campaign));

create table if not exists public.ad_spend (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  spent_on date not null,
  amount numeric(10,2) not null check (amount >= 0),
  impressions integer check (impressions is null or impressions >= 0),
  clicks integer check (clicks is null or clicks >= 0),
  platform_conversions integer check (platform_conversions is null or platform_conversions >= 0),
  created_at timestamptz not null default now(),
  unique (campaign_id, spent_on)
);

alter table public.orders
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists utm_content text,
  add column if not exists utm_term text;
create index if not exists orders_utm_campaign_idx on public.orders (lower(utm_campaign)) where utm_campaign is not null;

alter table public.cost_ingredients enable row level security;
alter table public.product_recipes enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.ad_spend enable row level security;

do $$
declare t text;
begin
  foreach t in array array['cost_ingredients', 'product_recipes', 'ad_campaigns', 'ad_spend'] loop
    execute format('drop policy if exists %I on public.%I', t || '_manager_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select private.user_role()) = any (array[''admin'',''szef''])) with check ((select private.user_role()) = any (array[''admin'',''szef'']))',
      t || '_manager_all', t
    );
  end loop;
end $$;

-- Unit cost per product and variant: a variant's own recipe wins, otherwise the base recipe applies.
create or replace function public.product_cost_table()
returns table (product_id text, variant_id text, variant_name text, cost numeric, has_recipe boolean)
language sql stable security definer set search_path = ''
as $$
  with line_cost as (
    select r.product_id, r.variant_id,
      sum(r.quantity * (i.purchase_price / i.purchase_quantity) / (1 - i.waste_percent / 100)) as cost
    from public.product_recipes r join public.cost_ingredients i on i.id = r.ingredient_id
    group by r.product_id, r.variant_id
  ),
  base as (select lc.product_id, lc.cost from line_cost lc where lc.variant_id is null)
  select p.id, null::text, null::text, b.cost, b.cost is not null
  from public.menu_products p left join base b on b.product_id = p.id
  union all
  select v.product_id, v.id, v.name, coalesce(vc.cost, b.cost), coalesce(vc.cost, b.cost) is not null
  from public.menu_product_variants v
  left join line_cost vc on vc.product_id = v.product_id and vc.variant_id = v.id
  left join base b on b.product_id = v.product_id
$$;

create or replace function public.analytics_report(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with settings as (select coalesce(food_cost_percent, 30) / 100 as food_cost from public.restaurant_settings where id = 1),
  costs as (select * from public.product_cost_table()),
  done as (
    select o.* from public.orders o
    where o.status = 'handed_off' and o.created_at >= p_from and o.created_at < p_to
  ),
  lines as (
    select d.id as order_id, d.source, i->>'productId' as product_id, coalesce(i->>'name', '?') as name, nullif(i->>'options', '') as option_name,
      greatest(coalesce((i->>'quantity')::numeric, 0) - case when jsonb_typeof(i->'refunded') = 'number' then (i->>'refunded')::numeric else 0 end, 0) as qty,
      coalesce((i->>'unitPrice')::numeric, 0) as price
    from done d, jsonb_array_elements(d.items) i
    where coalesce(case when jsonb_typeof(i->'cancelled') = 'boolean' then (i->>'cancelled')::boolean end, false) = false
  ),
  priced as (
    select l.*, l.qty * l.price as revenue,
      coalesce(vc.cost, bc.cost) as unit_cost,
      coalesce(vc.has_recipe, bc.has_recipe, false) as has_recipe
    from lines l
    left join costs bc on bc.product_id = l.product_id and bc.variant_id is null
    left join costs vc on vc.product_id = l.product_id and vc.variant_id is not null and lower(vc.variant_name) = lower(l.option_name)
  ),
  costed as (
    select p.*, p.qty * coalesce(case when p.has_recipe then p.unit_cost end, p.price * (select food_cost from settings)) as cogs from priced p
  ),
  order_cogs as (select order_id, sum(cogs) as cogs from costed group by order_id),
  spend as (
    select s.campaign_id, sum(s.amount) as amount, sum(s.impressions) as impressions, sum(s.clicks) as clicks, sum(s.platform_conversions) as conversions
    from public.ad_spend s
    where s.spent_on >= (p_from at time zone 'Europe/Warsaw')::date and s.spent_on < (p_to at time zone 'Europe/Warsaw')::date
    group by s.campaign_id
  ),
  customer_key as (
    select o.id, o.created_at, o.status, o.subtotal - o.discount as net, o.utm_campaign,
      coalesce(o.customer_id::text, nullif(regexp_replace(coalesce(o.phone, ''), '\D', '', 'g'), '')) as ckey
    from public.orders o where o.status <> 'cancelled' and o.created_at < p_to
  ),
  customers as (
    select ckey, count(*) as lifetime_orders, min(created_at) as first_at, max(created_at) as last_at,
      count(*) filter (where created_at >= p_from) as period_orders,
      sum(net) filter (where created_at >= p_from) as period_net,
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
  cancelled as (select * from public.orders o where o.status = 'cancelled' and o.created_at >= p_from and o.created_at < p_to)
  select jsonb_build_object(
    'summary', (
      select jsonb_build_object(
        'orders', count(*),
        'gross', coalesce(sum(d.subtotal), 0),
        'discounts', coalesce(sum(d.discount), 0),
        'net', coalesce(sum(d.subtotal - d.discount), 0),
        'deliveryFees', coalesce(sum(d.delivery_fee), 0),
        'cogs', coalesce(sum(oc.cogs), 0),
        'adSpend', (select coalesce(sum(amount), 0) from spend),
        'avgBasket', coalesce(avg(d.subtotal - d.discount), 0),
        'cancelled', (select count(*) from cancelled),
        'cancelledValue', (select coalesce(sum(total), 0) from cancelled),
        'estimatedShare', (select coalesce(sum(revenue) filter (where not has_recipe) / nullif(sum(revenue), 0), 0) from costed)
      ) from done d left join order_cogs oc on oc.order_id = d.id
    ),
    'daily', (
      select coalesce(jsonb_agg(x order by x.day), '[]') from (
        select to_char(d.created_at at time zone 'Europe/Warsaw', 'YYYY-MM-DD') as day, count(*) as orders,
          sum(d.subtotal - d.discount) as net, sum(d.discount) as discounts, sum(coalesce(oc.cogs, 0)) as cogs
        from done d left join order_cogs oc on oc.order_id = d.id group by 1
      ) x
    ),
    'channels', (
      select coalesce(jsonb_agg(x order by x.net desc), '[]') from (
        select coalesce(d.source, 'own') as source, d.type, count(*) as orders, sum(d.subtotal - d.discount) as net,
          sum(d.discount) as discounts, sum(coalesce(oc.cogs, 0)) as cogs
        from done d left join order_cogs oc on oc.order_id = d.id group by 1, 2
      ) x
    ),
    'products', (
      select coalesce(jsonb_agg(x order by x.revenue desc), '[]') from (
        select c.product_id, min(c.name) as name, sum(c.qty) as qty, sum(c.revenue) as revenue, sum(c.cogs) as cogs, bool_and(c.has_recipe) as has_recipe
        from costed c group by c.product_id
      ) x
    ),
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
          count(d.id) as orders, coalesce(sum(d.subtotal - d.discount), 0) as revenue,
          coalesce(sum(oc.cogs), 0) as cogs,
          count(distinct ck.ckey) filter (where cu.first_at >= p_from and cu.first_at = ck.created_at) as new_customers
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
          count(*) as orders, sum(d.subtotal - d.discount) as revenue
        from done d group by 1, 2
      ) x
    ),
    'customers', (
      select jsonb_build_object(
        'active', count(*) filter (where period_orders > 0),
        'new', count(*) filter (where first_at >= p_from),
        'returning', count(*) filter (where period_orders > 0 and first_at < p_from),
        'repeatInPeriod', count(*) filter (where period_orders >= 2),
        'avgOrdersPerCustomer', coalesce(avg(period_orders) filter (where period_orders > 0), 0),
        'avgBasket', coalesce(sum(period_net) / nullif(sum(period_orders), 0), 0),
        'avgDaysBetween', (
          select coalesce(avg(extract(epoch from (last_at - first_at)) / 86400 / (lifetime_orders - 1)), 0)
          from customers where lifetime_orders >= 2
        ),
        'segments', jsonb_build_object(
          'vip', count(*) filter (where lifetime_orders >= 5 and last_at >= p_to - interval '30 days'),
          'regular', count(*) filter (where lifetime_orders between 2 and 4 and last_at >= p_to - interval '30 days'),
          'oneTime', count(*) filter (where lifetime_orders = 1 and last_at >= p_to - interval '30 days'),
          'atRisk', count(*) filter (where lifetime_orders >= 2 and last_at < p_to - interval '30 days' and last_at >= p_to - interval '60 days'),
          'lost', count(*) filter (where last_at < p_to - interval '60 days')
        ),
        'top', (
          select coalesce(jsonb_agg(t), '[]') from (
            select cu.ckey, cu.lifetime_orders, cu.period_orders, cu.period_net, cu.lifetime_net, cu.first_at, cu.last_at,
              coalesce(pr.full_name, (select o.customer from public.orders o where coalesce(o.customer_id::text, nullif(regexp_replace(coalesce(o.phone, ''), '\D', '', 'g'), '')) = cu.ckey order by o.created_at desc limit 1)) as name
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

revoke all on function public.product_cost_table() from public, anon, authenticated;
revoke all on function public.analytics_report(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.product_cost_table() to service_role;
grant execute on function public.analytics_report(timestamptz, timestamptz) to service_role;
