-- Ujednolicenie definicji obrotu i zamówień między Raportami miesięcznymi, Zyskiem i sprzedażą oraz Statystykami klubu:
-- 1) Wszystkie nieanulowane zamówienia (status <> 'cancelled') z odjętymi zwrotami pozycji (refunds),
--    tak aby obrót po zwrotach był identyczny w każdym miejscu panelu.
-- 2) Dedykowana funkcja analytics_report_range(p_from, p_to, p_now) dla dokładnych granic dat w strefie Europe/Warsaw.
-- 3) W kanałach sprzedaży (channels) dodajemy delivery_fees i turnover = net + delivery_fees.
-- 4) W Statystykach klubu (marketing_kpis_range, marketing_stats_range) uwzględniamy zwroty i pełny obrót na wykresie.
-- 5) Czyścimy przeterminowany cache w monthly_reports zapisany w trakcie trwania zamkniętych miesięcy.

BEGIN;

CREATE OR REPLACE FUNCTION public.analytics_report_range(
  p_from timestamp with time zone,
  p_to timestamp with time zone,
  p_now timestamp with time zone DEFAULT now()
)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  WITH bounds AS (
    SELECT
      (p_from AT TIME ZONE 'Europe/Warsaw')::date AS from_day,
      ((LEAST(p_to, p_now) AT TIME ZONE 'Europe/Warsaw') - interval '1 microsecond')::date AS to_day
  ),
  b AS (
    SELECT
      from_day,
      GREATEST(from_day, to_day) AS to_day,
      p_from AS f,
      p_to AS t,
      LEAST(p_to, p_now) AS life_now
    FROM bounds
  ),
  settings AS (
    SELECT COALESCE((SELECT food_cost_percent FROM public.restaurant_settings WHERE id = 1), 30) / 100.0 AS food_cost
  ),
  costs AS (SELECT * FROM public.product_cost_table()),
  name_map AS MATERIALIZED (
    SELECT lower(trim(name)) AS n, min(id::text) AS id
    FROM public.menu_products
    GROUP BY 1
    HAVING count(*) = 1
  ),
  done_raw AS (
    SELECT
      o.id, o.created_at, o.source, o.type, o.subtotal, o.discount, o.delivery_fee, o.total, o.items, o.discount_breakdown,
      o.utm_source, o.utm_medium, o.utm_campaign, o.started_at, o.ready_at, o.handed_off_at, o.scheduled_for, o.eta,
      o.customer_id,
      EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = o.customer_id AND p.role = 'klient') AS club,
      (
        SELECT COALESCE(sum(least((i->>'refunded')::numeric, COALESCE((i->>'quantity')::numeric, 0)) * COALESCE((i->>'unitPrice')::numeric, 0)), 0)
        FROM jsonb_array_elements(o.items) i
        WHERE jsonb_typeof(i->'refunded') = 'number'
      ) AS refunds
    FROM public.orders o, b
    WHERE o.status <> 'cancelled' AND o.created_at >= b.f AND o.created_at < b.t
  ),
  done AS (
    SELECT
      r.*,
      greatest(r.subtotal - r.discount - r.refunds * CASE WHEN r.subtotal > 0 THEN (r.subtotal - r.discount) / r.subtotal ELSE 1 END, 0) AS net
    FROM done_raw r
  ),
  lines AS (
    SELECT
      d.id AS order_id,
      COALESCE(i->>'productId', nm.id) AS product_id,
      COALESCE(i->>'name', '?') AS name,
      nullif(i->>'options', '') AS option_name,
      (i ? 'packaging') AS is_packaging,
      i->>'packaging' AS packaging_kind,
      greatest(COALESCE((i->>'quantity')::numeric, 0) - CASE WHEN jsonb_typeof(i->'refunded') = 'number' THEN (i->>'refunded')::numeric ELSE 0 END, 0) AS qty,
      COALESCE((i->>'unitPrice')::numeric, 0) AS price
    FROM done d
    CROSS JOIN LATERAL jsonb_array_elements(d.items) i
    LEFT JOIN name_map nm ON nm.n = lower(trim(i->>'name'))
    WHERE COALESCE(CASE WHEN jsonb_typeof(i->'cancelled') = 'boolean' THEN (i->>'cancelled')::boolean END, false) = false
  ),
  priced AS (
    SELECT
      l.*,
      l.qty * l.price AS gross,
      COALESCE(vc.cost, bc.cost) AS unit_cost,
      COALESCE(vc.has_recipe, bc.has_recipe, false) AS has_recipe,
      COALESCE(nullif(vc.price, 0), nullif(bc.price, 0), l.price) AS menu_price
    FROM lines l
    LEFT JOIN costs bc ON bc.product_id = l.product_id AND bc.variant_id IS NULL
    LEFT JOIN LATERAL (
      SELECT c.cost, c.has_recipe, c.price
      FROM costs c
      WHERE c.product_id = l.product_id
        AND c.variant_id IS NOT NULL
        AND lower(trim(c.variant_name)) IN (
          SELECT lower(trim(x)) FROM unnest(string_to_array(COALESCE(l.option_name, ''), ',')) x
        )
      LIMIT 1
    ) vc ON true
  ),
  order_gross AS (
    SELECT order_id, sum(gross) FILTER (WHERE NOT is_packaging) AS food, COALESCE(sum(gross) FILTER (WHERE is_packaging), 0) AS packaging
    FROM priced
    GROUP BY order_id
  ),
  bill_packaging AS (
    SELECT i.bill_packaging AS kind, i.name, (i.purchase_price / i.purchase_quantity) / (1 - i.waste_percent / 100) AS unit_cost
    FROM public.cost_ingredients i
    WHERE i.bill_packaging IS NOT NULL
  ),
  costed AS (
    SELECT
      p.*,
      CASE
        WHEN p.is_packaging THEN p.gross
        ELSE p.gross * COALESCE(greatest(d.net - og.packaging, 0) / nullif(og.food, 0), 0)
      END AS net,
      CASE
        WHEN p.is_packaging THEN COALESCE(p.qty * bp.unit_cost, p.gross)
        WHEN p.has_recipe THEN p.qty * p.unit_cost
        ELSE p.qty * greatest(p.menu_price, p.price) * (SELECT food_cost FROM settings)
      END AS cogs,
      CASE WHEN p.is_packaging THEN bp.kind IS NOT NULL ELSE p.has_recipe END AS known_cost
    FROM priced p
    JOIN done d ON d.id = p.order_id
    JOIN order_gross og ON og.order_id = p.order_id
    LEFT JOIN bill_packaging bp ON p.is_packaging AND bp.kind = p.packaging_kind
  ),
  order_cogs AS (
    SELECT order_id, sum(cogs) AS cogs FROM costed GROUP BY order_id
  ),
  spend_days AS (
    SELECT s.campaign_id, s.spent_on, s.amount, s.impressions, s.clicks, s.platform_conversions
    FROM public.ad_spend s, b
    WHERE s.spent_on BETWEEN b.from_day AND b.to_day
  ),
  spend AS (
    SELECT campaign_id, sum(amount) AS amount, sum(impressions) AS impressions, sum(clicks) AS clicks, sum(platform_conversions) AS conversions
    FROM spend_days
    GROUP BY campaign_id
  ),
  customer_key AS (
    SELECT
      o.id, o.created_at, o.customer AS name,
      greatest(o.subtotal - o.discount - rf.amount * CASE WHEN o.subtotal > 0 THEN (o.subtotal - o.discount) / o.subtotal ELSE 1 END, 0) AS net,
      COALESCE(o.customer_id::text, nullif(regexp_replace(COALESCE(o.phone, ''), '\D', '', 'g'), '')) AS ckey
    FROM public.orders o
    CROSS JOIN b
    CROSS JOIN LATERAL (
      SELECT COALESCE(sum(least((i->>'refunded')::numeric, COALESCE((i->>'quantity')::numeric, 0)) * COALESCE((i->>'unitPrice')::numeric, 0)), 0) AS amount
      FROM jsonb_array_elements(o.items) i
      WHERE jsonb_typeof(i->'refunded') = 'number'
    ) rf
    WHERE o.status <> 'cancelled' AND o.created_at < b.t
  ),
  customers AS (
    SELECT
      ckey,
      count(*) AS lifetime_orders,
      min(created_at) AS first_at,
      max(created_at) AS last_at,
      count(*) FILTER (WHERE created_at >= (SELECT f FROM b)) AS period_orders,
      sum(net) FILTER (WHERE created_at >= (SELECT f FROM b)) AS period_net,
      sum(net) AS lifetime_net
    FROM customer_key
    WHERE ckey IS NOT NULL
    GROUP BY ckey
  ),
  ops AS (
    SELECT
      d.*,
      extract(epoch FROM (d.ready_at - d.started_at)) / 60 AS prep_min,
      COALESCE(d.scheduled_for, d.created_at + make_interval(mins => CASE WHEN d.eta LIKE '30%' THEN 45 ELSE 15 END)) AS promised,
      CASE WHEN d.type = 'Dostawa' THEN d.handed_off_at ELSE d.ready_at END AS fulfilled_at
    FROM done d
  ),
  cancelled AS (
    SELECT o.* FROM public.orders o, b WHERE o.status = 'cancelled' AND o.created_at >= b.f AND o.created_at < b.t
  )
  SELECT jsonb_build_object(
    'range', (SELECT jsonb_build_object('fromDay', from_day, 'toDay', to_day, 'days', to_day - from_day + 1) FROM b),
    'summary', (
      SELECT jsonb_build_object(
        'orders', count(*),
        'gross', COALESCE(sum(d.subtotal), 0),
        'discounts', COALESCE(sum(d.discount), 0),
        'refunds', COALESCE(sum(d.subtotal - d.discount - d.net), 0),
        'net', COALESCE(sum(d.net), 0),
        'deliveryFees', COALESCE(sum(d.delivery_fee), 0),
        'cogs', COALESCE(sum(oc.cogs), 0),
        'adSpend', (SELECT COALESCE(sum(amount), 0) FROM spend),
        'avgBasket', COALESCE(avg(d.net), 0),
        'cancelled', (SELECT count(*) FROM cancelled),
        'cancelledValue', (SELECT COALESCE(sum(total), 0) FROM cancelled),
        'estimatedShare', (SELECT COALESCE(sum(gross) FILTER (WHERE NOT known_cost) / nullif(sum(gross), 0), 0) FROM costed WHERE NOT is_packaging),
        'clubOrders', count(*) FILTER (WHERE d.club),
        'clubNet', COALESCE(sum(d.net) FILTER (WHERE d.club), 0),
        'clubDiscounts', COALESCE(sum(d.discount) FILTER (WHERE d.club), 0),
        'clubMembers', count(DISTINCT d.customer_id) FILTER (WHERE d.club)
      )
      FROM done d
      LEFT JOIN order_cogs oc ON oc.order_id = d.id
    ),
    'daily', (
      SELECT COALESCE(jsonb_agg(x ORDER BY x.day), '[]')
      FROM (
        SELECT
          to_char(d.created_at AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD') AS day,
          count(*) AS orders,
          sum(d.net) AS net,
          sum(d.discount) AS discounts,
          sum(COALESCE(oc.cogs, 0)) AS cogs
        FROM done d
        LEFT JOIN order_cogs oc ON oc.order_id = d.id
        GROUP BY 1
      ) x
    ),
    'channels', (
      SELECT COALESCE(jsonb_agg(x ORDER BY x.turnover DESC), '[]')
      FROM (
        SELECT
          COALESCE(d.source, 'own') AS source,
          d.type,
          count(*) AS orders,
          sum(d.net) AS net,
          sum(COALESCE(d.delivery_fee, 0)) AS delivery_fees,
          sum(d.net + COALESCE(d.delivery_fee, 0)) AS turnover,
          sum(d.discount) AS discounts,
          sum(COALESCE(oc.cogs, 0)) AS cogs,
          count(*) FILTER (WHERE d.club) AS club_orders,
          COALESCE(sum(d.net) FILTER (WHERE d.club), 0) AS club_net,
          COALESCE(sum(d.net + COALESCE(d.delivery_fee, 0)) FILTER (WHERE d.club), 0) AS club_turnover
        FROM done d
        LEFT JOIN order_cogs oc ON oc.order_id = d.id
        GROUP BY 1, 2
      ) x
    ),
    'products', (
      SELECT COALESCE(jsonb_agg(x ORDER BY x.revenue DESC), '[]')
      FROM (
        SELECT c.product_id, min(c.name) AS name, sum(c.qty) AS qty, sum(c.net) AS revenue, sum(c.gross) AS gross, sum(c.cogs) AS cogs, bool_and(c.has_recipe) AS has_recipe
        FROM costed c
        WHERE NOT c.is_packaging
        GROUP BY c.product_id, CASE WHEN c.product_id IS NULL THEN lower(c.name) END
      ) x
    ),
    'packaging', (
      SELECT jsonb_build_object(
        'qty', COALESCE(sum(qty), 0),
        'revenue', COALESCE(sum(net), 0),
        'cogs', COALESCE(sum(cogs), 0),
        'kinds', COALESCE((
          SELECT jsonb_agg(k ORDER BY k.revenue DESC)
          FROM (
            SELECT packaging_kind AS kind, min(name) AS name, sum(qty) AS qty, sum(net) AS revenue, sum(cogs) AS cogs, bool_and(known_cost) AS has_cost
            FROM costed
            WHERE is_packaging
            GROUP BY packaging_kind
          ) k
        ), '[]')
      )
      FROM costed
      WHERE is_packaging
    ),
    'discountKinds', (
      SELECT COALESCE(jsonb_agg(x ORDER BY x.amount DESC), '[]')
      FROM (
        SELECT e->>'kind' AS kind, e->>'label' AS label, count(*) AS uses, sum((e->>'amount')::numeric) AS amount
        FROM done d, jsonb_array_elements(COALESCE(d.discount_breakdown, '[]')) e
        GROUP BY 1, 2
        UNION ALL
        SELECT 'unknown', 'Starsze zamówienia (bez opisu rabatu)', count(*), sum(d.discount - COALESCE(bd.amount, 0))
        FROM done d
        LEFT JOIN LATERAL (SELECT sum((e->>'amount')::numeric) AS amount FROM jsonb_array_elements(COALESCE(d.discount_breakdown, '[]')) e) bd ON true
        WHERE d.discount - COALESCE(bd.amount, 0) > 0.005
        HAVING count(*) > 0
      ) x
    ),
    'campaigns', (
      SELECT COALESCE(jsonb_agg(x ORDER BY x.spend DESC), '[]')
      FROM (
        SELECT
          c.id, c.platform, c.name, c.utm_campaign, c.status, c.budget, c.starts_on, c.ends_on,
          COALESCE(s.amount, 0) AS spend, s.impressions, s.clicks, s.conversions,
          count(d.id) AS orders, COALESCE(sum(d.net), 0) AS revenue, COALESCE(sum(oc.cogs), 0) AS cogs,
          count(DISTINCT ck.ckey) FILTER (WHERE cu.first_at = ck.created_at) AS new_customers
        FROM public.ad_campaigns c
        LEFT JOIN spend s ON s.campaign_id = c.id
        LEFT JOIN done d ON lower(d.utm_campaign) = lower(c.utm_campaign)
        LEFT JOIN order_cogs oc ON oc.order_id = d.id
        LEFT JOIN customer_key ck ON ck.id = d.id
        LEFT JOIN customers cu ON cu.ckey = ck.ckey
        GROUP BY c.id, s.amount, s.impressions, s.clicks, s.conversions
      ) x
    ),
    'utmSources', (
      SELECT COALESCE(jsonb_agg(x ORDER BY x.orders DESC), '[]')
      FROM (
        SELECT COALESCE(lower(d.utm_source), '(brak UTM)') AS source, COALESCE(lower(d.utm_medium), '-') AS medium, count(*) AS orders, sum(d.net) AS revenue
        FROM done d
        GROUP BY 1, 2
      ) x
    ),
    'club', public.club_lifecycle((SELECT life_now FROM b)),
    'customers', (
      SELECT jsonb_build_object(
        'active', count(*) FILTER (WHERE period_orders > 0),
        'new', count(*) FILTER (WHERE first_at >= (SELECT f FROM b)),
        'returning', count(*) FILTER (WHERE period_orders > 0 AND first_at < (SELECT f FROM b)),
        'repeatInPeriod', count(*) FILTER (WHERE period_orders >= 2),
        'avgOrdersPerCustomer', COALESCE(avg(period_orders) FILTER (WHERE period_orders > 0), 0),
        'avgBasket', COALESCE(sum(period_net) / nullif(sum(period_orders), 0), 0),
        'avgDaysBetween', COALESCE(avg(extract(epoch FROM (last_at - first_at)) / 86400 / (lifetime_orders - 1)) FILTER (WHERE lifetime_orders >= 2), 0),
        'total', count(*),
        'segments', jsonb_build_object(
          'vip', count(*) FILTER (WHERE lifetime_orders >= 5 AND last_at >= (SELECT life_now FROM b) - interval '30 days'),
          'regular', count(*) FILTER (WHERE lifetime_orders BETWEEN 2 AND 4 AND last_at >= (SELECT life_now FROM b) - interval '30 days'),
          'oneTime', count(*) FILTER (WHERE lifetime_orders = 1 AND last_at >= (SELECT life_now FROM b) - interval '30 days'),
          'atRisk', count(*) FILTER (WHERE last_at < (SELECT life_now FROM b) - interval '30 days' AND last_at >= (SELECT life_now FROM b) - interval '90 days'),
          'lost', count(*) FILTER (WHERE last_at < (SELECT life_now FROM b) - interval '90 days')
        ),
        'top', (
          SELECT COALESCE(jsonb_agg(t), '[]')
          FROM (
            SELECT
              cu.ckey, cu.lifetime_orders, cu.period_orders, cu.period_net, cu.lifetime_net, cu.first_at, cu.last_at,
              COALESCE(pr.full_name, (SELECT ck.name FROM customer_key ck WHERE ck.ckey = cu.ckey ORDER BY ck.created_at DESC LIMIT 1)) AS name
            FROM customers cu
            LEFT JOIN public.profiles pr ON pr.id::text = cu.ckey
            WHERE cu.period_orders > 0
            ORDER BY cu.period_net DESC NULLS LAST
            LIMIT 10
          ) t
        )
      )
      FROM customers
    ),
    'operations', (
      SELECT jsonb_build_object(
        'timed', count(*) FILTER (WHERE prep_min BETWEEN 0 AND 180),
        'avgPrep', COALESCE(avg(prep_min) FILTER (WHERE prep_min BETWEEN 0 AND 180), 0),
        'p90Prep', COALESCE(percentile_cont(0.9) WITHIN GROUP (ORDER BY prep_min) FILTER (WHERE prep_min BETWEEN 0 AND 180), 0),
        'late', count(*) FILTER (WHERE fulfilled_at > promised + interval '5 minutes'),
        'checked', count(*) FILTER (WHERE fulfilled_at IS NOT NULL),
        'avgLateMinutes', COALESCE(avg(extract(epoch FROM (fulfilled_at - promised)) / 60) FILTER (WHERE fulfilled_at > promised + interval '5 minutes'), 0),
        'byType', (
          SELECT COALESCE(jsonb_agg(t), '[]')
          FROM (
            SELECT type, count(*) AS orders, avg(prep_min) FILTER (WHERE prep_min BETWEEN 0 AND 180) AS avg_prep,
              count(*) FILTER (WHERE fulfilled_at > promised + interval '5 minutes') AS late
            FROM ops
            GROUP BY type
          ) t
        ),
        'byHour', (
          SELECT COALESCE(jsonb_agg(t ORDER BY t.hour), '[]')
          FROM (
            SELECT extract(hour FROM created_at AT TIME ZONE 'Europe/Warsaw')::int AS hour, count(*) AS orders,
              avg(prep_min) FILTER (WHERE prep_min BETWEEN 0 AND 180) AS avg_prep,
              count(*) FILTER (WHERE fulfilled_at > promised + interval '5 minutes') AS late
            FROM ops
            GROUP BY 1
          ) t
        ),
        'cancelReasons', (
          SELECT COALESCE(jsonb_agg(t ORDER BY t.count DESC), '[]')
          FROM (
            SELECT COALESCE(nullif(cancel_reason, ''), 'Nie podano powodu') AS reason, COALESCE(cancelled_from, '-') AS stage,
              COALESCE(cancelled_by, 'nieznane') AS who, count(*) AS count, sum(total) AS value
            FROM cancelled
            GROUP BY 1, 2, 3
          ) t
        )
      )
      FROM ops
    )
  )
$function$;

CREATE OR REPLACE FUNCTION public.analytics_report(p_days integer, p_now timestamp with time zone DEFAULT now())
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT public.analytics_report_range(
    (((p_now AT TIME ZONE 'Europe/Warsaw')::date - (greatest(1, least(p_days, 365)) - 1))::timestamp AT TIME ZONE 'Europe/Warsaw'),
    p_now,
    p_now
  );
$function$;

REVOKE ALL ON FUNCTION public.analytics_report_range(timestamp with time zone, timestamp with time zone, timestamp with time zone) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_report_range(timestamp with time zone, timestamp with time zone, timestamp with time zone) TO service_role;

CREATE OR REPLACE FUNCTION public.marketing_kpis_range(
  p_from timestamptz,
  p_to timestamptz,
  p_prev_from timestamptz,
  p_prev_to timestamptz,
  p_now timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
WITH b AS (
  SELECT
    p_from AS m_start, p_to AS m_end, p_prev_from AS p_start, p_prev_to AS p_end,
    p_now - interval '30 days' AS a_from,
    p_now - interval '60 days' AS a_prev,
    p_now - interval '90 days' AS r_from
),
o AS (
  SELECT
    o.customer_id,
    greatest(
      o.total - coalesce((
        SELECT sum(least((i->>'refunded')::numeric, coalesce((i->>'quantity')::numeric, 0)) * coalesce((i->>'unitPrice')::numeric, 0))
        FROM jsonb_array_elements(o.items) i
        WHERE jsonb_typeof(i->'refunded') = 'number'
      ), 0) * CASE WHEN o.subtotal > 0 THEN (o.subtotal - o.discount) / o.subtotal ELSE 1 END,
      0
    ) AS total,
    o.discount,
    o.club_savings,
    o.created_at,
    coalesce(o.source, 'own') AS source
  FROM orders o, b
  WHERE o.created_at >= least(b.p_start, b.m_start) AND o.created_at < greatest(b.p_end, b.m_end) AND o.status <> 'cancelled'
),
act AS (
  SELECT t.user_id AS id, t.created_at FROM point_transactions t, b WHERE t.created_at >= b.a_prev AND t.kind <> 'staff'
  UNION ALL
  SELECT o.customer_id, o.created_at FROM orders o, b WHERE o.customer_id IS NOT NULL AND o.created_at >= b.a_prev AND o.status <> 'cancelled'
),
cur AS (SELECT o.* FROM o, b WHERE o.created_at >= b.m_start AND o.created_at < b.m_end),
prev AS (SELECT o.* FROM o, b WHERE o.created_at >= b.p_start AND o.created_at < b.p_end),
cur_c AS (SELECT customer_id, count(*) n FROM cur WHERE customer_id IS NOT NULL GROUP BY 1),
prev_c AS (SELECT customer_id, count(*) n FROM prev WHERE customer_id IS NOT NULL GROUP BY 1),
ev AS (
  SELECT e.source, e.amount, e.created_at FROM marketing_events e, b
  WHERE e.created_at >= least(b.p_start, b.m_start) AND e.created_at < greatest(b.p_end, b.m_end) AND e.source IN ('wheel', 'reward')
),
lc AS (SELECT public.club_lifecycle(p_now) AS j),
members AS (SELECT p.id, p.created_at FROM profiles p WHERE p.role = 'klient')
SELECT jsonb_build_object(
  'period', (SELECT jsonb_build_object('from', m_start, 'to', m_end, 'previousFrom', p_start, 'previousTo', p_end) FROM b),
  'sales', jsonb_build_object(
    'revenue', (SELECT coalesce(sum(total), 0) FROM cur),
    'previous', (SELECT coalesce(sum(total), 0) FROM prev),
    'orders', (SELECT count(*) FROM cur),
    'previousOrders', (SELECT count(*) FROM prev),
    'days', (SELECT count(DISTINCT (created_at AT TIME ZONE 'Europe/Warsaw')::date) FROM cur),
    'channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('source', source, 'orders', n, 'revenue', r) ORDER BY r DESC)
      FROM (SELECT source, count(*) n, sum(total) r FROM cur GROUP BY source) c
    ), '[]'::jsonb)
  ),
  'revenue', jsonb_build_object(
    'value', (SELECT coalesce(sum(total), 0) FROM cur WHERE customer_id IS NOT NULL),
    'previous', (SELECT coalesce(sum(total), 0) FROM prev WHERE customer_id IS NOT NULL),
    'orders', (SELECT count(*) FROM cur WHERE customer_id IS NOT NULL),
    'previousOrders', (SELECT count(*) FROM prev WHERE customer_id IS NOT NULL),
    'savings', (SELECT coalesce(sum(club_savings), 0) FROM cur WHERE customer_id IS NOT NULL),
    'allOrders', (SELECT count(*) FROM cur),
    'allRevenue', (SELECT coalesce(sum(total), 0) FROM cur)
  ),
  'active', jsonb_build_object(
    'value', (SELECT (j->>'active')::int FROM lc),
    'previous', (SELECT count(DISTINCT id) FROM act, b WHERE created_at >= b.a_prev AND created_at < b.a_from),
    'total', (SELECT count(*) FROM members),
    'newMembers', (SELECT count(*) FROM members, b WHERE created_at >= b.m_start AND created_at < b.m_end),
    'buyers', (SELECT count(*) FROM cur_c)
  ),
  'repeat', jsonb_build_object(
    'customers', (SELECT count(*) FROM cur_c),
    'repeatCustomers', (SELECT count(*) FROM cur_c WHERE n > 1),
    'previousCustomers', (SELECT count(*) FROM prev_c),
    'previousRepeat', (SELECT count(*) FROM prev_c WHERE n > 1)
  ),
  'cost', jsonb_build_object(
    'discounts', (SELECT coalesce(sum(discount), 0) FROM cur),
    'clubDiscounts', (SELECT coalesce(sum(club_savings), 0) FROM cur),
    'wheel', (SELECT coalesce(sum(amount), 0) FROM ev, b WHERE source = 'wheel' AND created_at >= b.m_start AND created_at < b.m_end),
    'rewards', (SELECT coalesce(sum(amount), 0) FROM ev, b WHERE source = 'reward' AND created_at >= b.m_start AND created_at < b.m_end),
    'previous', (SELECT coalesce(sum(discount), 0) FROM prev)
      + (SELECT coalesce(sum(amount), 0) FROM ev, b WHERE created_at >= b.p_start AND created_at < b.p_end)
  ),
  'lifecycle', (SELECT j FROM lc)
);
$fn$;

CREATE OR REPLACE FUNCTION public.marketing_stats_range(
  p_silver integer,
  p_gold integer,
  p_from timestamptz,
  p_to timestamptz
)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
WITH b AS (
  SELECT p_from AS f, p_to AS t,
    (p_from AT TIME ZONE 'Europe/Warsaw')::date AS d_from,
    ((p_to AT TIME ZONE 'Europe/Warsaw') - interval '1 microsecond')::date AS d_last
),
days AS (SELECT g::date AS d FROM b, generate_series(b.d_from, b.d_last, interval '1 day') g),
ev AS (
  SELECT (t.created_at AT TIME ZONE 'Europe/Warsaw')::date AS d, t.user_id AS id
  FROM point_transactions t, b WHERE t.created_at >= b.f AND t.created_at < b.t AND t.kind <> 'staff' AND t.amount > 0
  UNION
  SELECT (o.created_at AT TIME ZONE 'Europe/Warsaw')::date, o.customer_id
  FROM orders o, b WHERE o.created_at >= b.f AND o.created_at < b.t AND o.status <> 'cancelled' AND o.customer_id IS NOT NULL
),
ev_day AS (SELECT d, count(*) AS n FROM ev GROUP BY d),
ord AS (
  SELECT
    (o.created_at AT TIME ZONE 'Europe/Warsaw')::date AS d,
    o.customer_id,
    greatest(
      o.total - coalesce((
        SELECT sum(least((i->>'refunded')::numeric, coalesce((i->>'quantity')::numeric, 0)) * coalesce((i->>'unitPrice')::numeric, 0))
        FROM jsonb_array_elements(o.items) i
        WHERE jsonb_typeof(i->'refunded') = 'number'
      ), 0) * CASE WHEN o.subtotal > 0 THEN (o.subtotal - o.discount) / o.subtotal ELSE 1 END,
      0
    ) AS total,
    o.discount
  FROM orders o, b
  WHERE o.created_at >= b.f AND o.created_at < b.t AND o.status <> 'cancelled'
),
od AS (
  SELECT d,
    count(*) FILTER (WHERE customer_id IS NOT NULL) AS club,
    count(*) AS total_orders,
    coalesce(sum(total), 0) AS revenue,
    coalesce(sum(total) FILTER (WHERE customer_id IS NOT NULL), 0) AS club_revenue
  FROM ord GROUP BY 1
),
mev AS (
  SELECT (e.created_at AT TIME ZONE 'Europe/Warsaw')::date AS d, e.source, e.amount, e.ref_id::text AS ref_id
  FROM marketing_events e, b WHERE e.created_at >= b.f AND e.created_at < b.t AND e.source IN ('wheel', 'reward')
),
newm AS (
  SELECT (p.created_at AT TIME ZONE 'Europe/Warsaw')::date AS d
  FROM profiles p, b WHERE p.role = 'klient' AND p.created_at >= b.f AND p.created_at < b.t
),
weeks AS (
  SELECT greatest(w::date, b.d_from) AS w_from, least((w + interval '6 days')::date, b.d_last) AS w_to
  FROM b, generate_series(date_trunc('week', b.d_from::timestamp), b.d_last::timestamp, interval '1 week') w
),
week_rows AS (
  SELECT w.w_from, w.w_to,
    (SELECT count(*) FROM ord WHERE d BETWEEN w.w_from AND w.w_to) AS orders,
    (SELECT coalesce(sum(total), 0) FROM ord WHERE d BETWEEN w.w_from AND w.w_to) AS revenue,
    (SELECT count(*) FROM ord WHERE customer_id IS NOT NULL AND d BETWEEN w.w_from AND w.w_to) AS club_orders,
    (SELECT coalesce(sum(discount), 0) FROM ord WHERE d BETWEEN w.w_from AND w.w_to) AS discounts,
    (SELECT coalesce(sum(amount), 0) FROM mev WHERE source = 'reward' AND d BETWEEN w.w_from AND w.w_to) AS rewards,
    (SELECT count(DISTINCT id) FROM ev WHERE d BETWEEN w.w_from AND w.w_to) AS customers,
    (SELECT count(*) FROM newm WHERE d BETWEEN w.w_from AND w.w_to) AS new_members,
    (SELECT coalesce(jsonb_object_agg(ref_id, n), '{}'::jsonb) FROM (
      SELECT ref_id, count(*) AS n FROM mev WHERE source = 'wheel' AND d BETWEEN w.w_from AND w.w_to GROUP BY ref_id
    ) s) AS wheel_spins
  FROM weeks w
),
tx AS (SELECT t.amount, t.kind FROM point_transactions t, b WHERE t.created_at >= b.f AND t.created_at < b.t AND t.kind <> 'staff'),
top AS (
  SELECT r.reward AS name, count(*) AS n, coalesce(sum(r.cost), 0) AS stars
  FROM reward_redemptions r, b WHERE r.created_at >= b.f AND r.created_at < b.t
  GROUP BY r.reward ORDER BY n DESC, name LIMIT 5
)
SELECT jsonb_build_object(
  'activity', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'date', days.d,
      'customers', coalesce(ev_day.n, 0),
      'orders', coalesce(od.club, 0),
      'allOrders', coalesce(od.total_orders, 0),
      'revenue', coalesce(od.revenue, 0),
      'clubRevenue', coalesce(od.club_revenue, 0)
    ) ORDER BY days.d)
    FROM days LEFT JOIN ev_day ON ev_day.d = days.d LEFT JOIN od ON od.d = days.d
  ), '[]'::jsonb),
  'weeks', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'from', w_from, 'to', w_to, 'orders', orders, 'revenue', revenue, 'clubOrders', club_orders,
      'discounts', discounts, 'rewards', rewards, 'customers', customers, 'newMembers', new_members, 'wheelSpins', wheel_spins
    ) ORDER BY w_from)
    FROM week_rows
  ), '[]'::jsonb),
  'tiers', (
    SELECT jsonb_build_object(
      'gold', count(*) FILTER (WHERE coalesce(status_points, 0) >= p_gold),
      'silver', count(*) FILTER (WHERE coalesce(status_points, 0) >= p_silver AND coalesce(status_points, 0) < p_gold),
      'fan', count(*) FILTER (WHERE coalesce(status_points, 0) < p_silver),
      'balance', coalesce(sum(points), 0)
    )
    FROM profiles WHERE role = 'klient'
  ),
  'stars', jsonb_build_object(
    'earned', (SELECT coalesce(sum(amount), 0) FROM tx WHERE amount > 0 AND kind <> 'refund'),
    'redeemed', (SELECT coalesce(-sum(amount), 0) FROM tx WHERE amount < 0 AND kind IN ('redeem', 'spin_cost'))
  ),
  'claimedRewards', (SELECT count(*) FROM reward_redemptions r, b WHERE r.created_at >= b.f AND r.created_at < b.t),
  'claimedCodes', (SELECT count(*) FROM promo_code_uses u, b WHERE u.created_at >= b.f AND u.created_at < b.t),
  'topRewards', coalesce((SELECT jsonb_agg(jsonb_build_object('name', name, 'count', n, 'stars', stars) ORDER BY n DESC, name) FROM top), '[]'::jsonb)
);
$$;

-- Usuwamy zamrożone raporty miesięczne sprzed końca danego miesiąca, żeby przeliczyły się za pełny miesiąc.
DELETE FROM public.monthly_reports
WHERE month < to_char(now() AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM');

CREATE OR REPLACE FUNCTION public.marketing_kpis(p_now timestamp with time zone DEFAULT now())
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
WITH b0 AS (
  SELECT
    (date_trunc('month', p_now AT TIME ZONE 'Europe/Warsaw') AT TIME ZONE 'Europe/Warsaw') AS m_start,
    ((date_trunc('month', p_now AT TIME ZONE 'Europe/Warsaw') - interval '1 month') AT TIME ZONE 'Europe/Warsaw') AS p_start,
    p_now - interval '30 days' AS a_from,
    p_now - interval '60 days' AS a_prev,
    p_now - interval '90 days' AS r_from
),
b AS (SELECT *, least(p_start + (p_now - m_start), m_start) AS p_end FROM b0),
o AS (
  SELECT
    o.customer_id,
    greatest(
      o.total - coalesce((
        SELECT sum(least((i->>'refunded')::numeric, coalesce((i->>'quantity')::numeric, 0)) * coalesce((i->>'unitPrice')::numeric, 0))
        FROM jsonb_array_elements(o.items) i
        WHERE jsonb_typeof(i->'refunded') = 'number'
      ), 0) * CASE WHEN o.subtotal > 0 THEN (o.subtotal - o.discount) / o.subtotal ELSE 1 END,
      0
    ) AS total,
    o.discount,
    o.club_savings,
    o.created_at,
    coalesce(o.source, 'own') AS source
  FROM orders o, b
  WHERE o.created_at >= least(b.p_start, b.r_from) AND o.status <> 'cancelled'
),
act AS (
  SELECT t.user_id AS id, t.created_at FROM point_transactions t, b WHERE t.created_at >= b.r_from AND t.kind <> 'staff'
  UNION ALL
  SELECT o.customer_id, o.created_at FROM o, b WHERE o.customer_id IS NOT NULL AND o.created_at >= b.r_from
),
seen AS (SELECT id, max(created_at) AS last_at FROM act GROUP BY id),
cur AS (SELECT o.* FROM o, b WHERE o.created_at >= b.m_start),
prev AS (SELECT o.* FROM o, b WHERE o.created_at >= b.p_start AND o.created_at < b.p_end),
cur_c AS (SELECT customer_id, count(*) n FROM cur WHERE customer_id IS NOT NULL GROUP BY 1),
prev_c AS (SELECT customer_id, count(*) n FROM prev WHERE customer_id IS NOT NULL GROUP BY 1),
ev AS (
  SELECT e.source, e.amount, e.created_at FROM marketing_events e, b
  WHERE e.created_at >= b.p_start AND e.source IN ('wheel', 'reward')
),
lc AS (SELECT public.club_lifecycle(p_now) AS j),
members AS (
  SELECT p.id, p.created_at, s.last_at
  FROM profiles p LEFT JOIN seen s ON s.id = p.id
  WHERE p.role = 'klient'
)
SELECT jsonb_build_object(
  'period', (SELECT jsonb_build_object('from', m_start, 'previousFrom', p_start, 'previousTo', p_end) FROM b),
  'sales', jsonb_build_object(
    'revenue', (SELECT coalesce(sum(total), 0) FROM cur),
    'previous', (SELECT coalesce(sum(total), 0) FROM prev),
    'orders', (SELECT count(*) FROM cur),
    'previousOrders', (SELECT count(*) FROM prev),
    'days', (SELECT count(DISTINCT (created_at AT TIME ZONE 'Europe/Warsaw')::date) FROM cur),
    'channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('source', source, 'orders', n, 'revenue', r) ORDER BY r DESC)
      FROM (SELECT source, count(*) n, sum(total) r FROM cur GROUP BY source) c
    ), '[]'::jsonb)
  ),
  'revenue', jsonb_build_object(
    'value', (SELECT coalesce(sum(total), 0) FROM cur WHERE customer_id IS NOT NULL),
    'previous', (SELECT coalesce(sum(total), 0) FROM prev WHERE customer_id IS NOT NULL),
    'orders', (SELECT count(*) FROM cur WHERE customer_id IS NOT NULL),
    'previousOrders', (SELECT count(*) FROM prev WHERE customer_id IS NOT NULL),
    'savings', (SELECT coalesce(sum(club_savings), 0) FROM cur WHERE customer_id IS NOT NULL),
    'allOrders', (SELECT count(*) FROM cur),
    'allRevenue', (SELECT coalesce(sum(total), 0) FROM cur)
  ),
  'active', jsonb_build_object(
    'value', (SELECT (j->>'active')::int FROM lc),
    'previous', (SELECT count(DISTINCT id) FROM act, b WHERE created_at >= b.a_prev AND created_at < b.a_from),
    'total', (SELECT count(*) FROM members),
    'newMembers', (SELECT count(*) FROM members, b WHERE created_at >= b.m_start),
    'buyers', (SELECT count(*) from cur_c)
  ),
  'repeat', jsonb_build_object(
    'customers', (SELECT count(*) FROM cur_c),
    'repeatCustomers', (SELECT count(*) FROM cur_c WHERE n > 1),
    'previousCustomers', (SELECT count(*) FROM prev_c),
    'previousRepeat', (SELECT count(*) FROM prev_c WHERE n > 1)
  ),
  'cost', jsonb_build_object(
    'discounts', (SELECT coalesce(sum(discount), 0) FROM cur),
    'clubDiscounts', (SELECT coalesce(sum(club_savings), 0) FROM cur),
    'wheel', (SELECT coalesce(sum(amount), 0) FROM ev, b WHERE source = 'wheel' AND created_at >= b.m_start),
    'rewards', (SELECT coalesce(sum(amount), 0) FROM ev, b WHERE source = 'reward' AND created_at >= b.m_start),
    'previous', (SELECT coalesce(sum(discount), 0) FROM prev)
      + (SELECT coalesce(sum(amount), 0) FROM ev, b WHERE created_at < b.p_end)
  ),
  'lifecycle', (SELECT j FROM lc)
);
$fn$;

SELECT nextval('private.analytics_version_seq');

REVOKE ALL ON FUNCTION public.marketing_kpis(timestamp with time zone) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marketing_kpis(timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.marketing_kpis_range(timestamptz, timestamptz, timestamptz, timestamptz, timestamptz) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketing_stats_range(integer, integer, timestamptz, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marketing_kpis_range(timestamptz, timestamptz, timestamptz, timestamptz, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.marketing_stats_range(integer, integer, timestamptz, timestamptz) TO service_role;

COMMIT;
