-- Promotion results used to page every handed-off order with its full items JSON into Node just to price it.
-- This returns one slim row per order with net and raw-material cost already computed (same rules as analytics_report).
DROP FUNCTION IF EXISTS public.promotion_order_points(timestamp with time zone, timestamp with time zone);
-- Returned as one jsonb array so PostgREST's max-rows limit cannot cut the history short.
CREATE OR REPLACE FUNCTION public.promotion_order_points(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with settings as (select coalesce((select food_cost_percent from public.restaurant_settings where id = 1), 30) / 100.0 as food_cost),
  costs as materialized (select * from public.product_cost_table()),
  name_map as materialized (select lower(trim(name)) as n, min(id::text) as id from public.menu_products group by 1 having count(*) = 1),
  bill_packaging as materialized (
    select i.bill_packaging as kind, (i.purchase_price / i.purchase_quantity) / (1 - coalesce(i.waste_percent, 0) / 100) as unit_cost
    from public.cost_ingredients i where i.bill_packaging is not null and i.purchase_quantity > 0
  ),
  done as materialized (
    select o.id, o.created_at, o.subtotal, o.discount, o.items, o.discount_breakdown, o.customer_id, o.phone,
      (select coalesce(sum(least((i->>'refunded')::numeric, coalesce((i->>'quantity')::numeric, 0)) * coalesce((i->>'unitPrice')::numeric, 0)), 0)
        from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) i
        where jsonb_typeof(i->'refunded') = 'number') as refunds
    from public.orders o
    where o.status = 'handed_off' and o.created_at >= p_from and o.created_at < p_to
  ),
  lines as (
    select d.id as order_id, coalesce(i->>'productId', nm.id) as product_id, nullif(i->>'options', '') as option_name,
      coalesce(jsonb_typeof(i->'packaging') = 'string', false) as is_packaging, i->>'packaging' as packaging_kind,
      greatest(coalesce((i->>'quantity')::numeric, 0) - case when jsonb_typeof(i->'refunded') = 'number' then (i->>'refunded')::numeric else 0 end, 0) as qty,
      coalesce((i->>'unitPrice')::numeric, 0) as price
    from done d
    cross join lateral jsonb_array_elements(case when jsonb_typeof(d.items) = 'array' then d.items else '[]'::jsonb end) i
    left join name_map nm on nm.n = lower(trim(i->>'name'))
    where coalesce(case when jsonb_typeof(i->'cancelled') = 'boolean' then (i->>'cancelled')::boolean end, false) = false
  ),
  costed as (
    select l.order_id,
      case
        when l.is_packaging then l.qty * coalesce(bp.unit_cost, l.price)
        when vc.product_id is not null and vc.has_recipe and vc.cost is not null then l.qty * vc.cost
        when vc.product_id is null and bc.has_recipe and bc.cost is not null then l.qty * bc.cost
        else l.qty * greatest(coalesce(nullif(vc.price, 0), nullif(bc.price, 0), l.price), l.price) * (select food_cost from settings)
      end as cogs
    from lines l
    left join bill_packaging bp on l.is_packaging and bp.kind = l.packaging_kind
    left join costs bc on not l.is_packaging and bc.product_id::text = l.product_id and bc.variant_id is null
    left join lateral (
      select c.product_id, c.cost, c.has_recipe, c.price from costs c
      where not l.is_packaging and c.product_id::text = l.product_id and c.variant_id is not null
        and lower(trim(c.variant_name)) in (select lower(trim(x)) from unnest(string_to_array(coalesce(l.option_name, ''), ',')) x)
      limit 1
    ) vc on true
  ),
  order_cogs as (select order_id, sum(cogs) as cogs from costed group by order_id)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'created_at', d.created_at,
    'net', round(greatest(d.subtotal - d.discount - d.refunds * case when d.subtotal > 0 then (d.subtotal - d.discount) / d.subtotal else 1 end, 0), 4),
    'cogs', round(coalesce(oc.cogs, 0), 4),
    'promos', coalesce((select jsonb_agg(jsonb_build_object('promotionId', e->>'promotionId', 'label', e->>'label', 'amount', e->'amount'))
      from jsonb_array_elements(case when jsonb_typeof(d.discount_breakdown) = 'array' then d.discount_breakdown else '[]'::jsonb end) e
      where e->>'kind' = 'promotion'), '[]'::jsonb),
    'customer_id', d.customer_id, 'phone', d.phone
  ) order by d.created_at), '[]'::jsonb)
  from done d left join order_cogs oc on oc.order_id = d.id
$function$;

REVOKE ALL ON FUNCTION public.promotion_order_points(timestamp with time zone, timestamp with time zone) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promotion_order_points(timestamp with time zone, timestamp with time zone) TO service_role;
