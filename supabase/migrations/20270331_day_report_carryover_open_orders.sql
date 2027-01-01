-- Carry over unpaid orders still hanging on the bar across closed days.
-- Settled orders (paid_at set) and cancelled orders (cancelled_at set) stay in the day they were finalized.
-- Unpaid open orders (new/preparing/ready) are excluded when closing a day and included on the live day
-- (up to the end of today in Europe/Warsaw, without pulling in future scheduled days).

BEGIN;

DROP FUNCTION IF EXISTS public.day_report_rows(timestamp with time zone, timestamp with time zone, boolean);

CREATE OR REPLACE FUNCTION public.day_report_rows(
  p_from timestamp with time zone,
  p_to timestamp with time zone,
  p_to_exclusive boolean DEFAULT false,
  p_include_open boolean DEFAULT false,
  p_exclude_open boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'status', o.status, 'type', o.type, 'source', o.source,
        'discount', o.discount, 'delivery_fee', o.delivery_fee, 'total', o.total,
        'created_at', o.created_at, 'scheduled_for', o.scheduled_for, 'paid_at', o.paid_at,
        'catering_reservation_id', o.catering_reservation_id, 'note', o.note,
        'items', coalesce((
          select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'quantity', i->'quantity', 'name', i->'name', 'unitPrice', i->'unitPrice', 'cancelled', i->'cancelled',
            'refunded', i->'refunded', 'vat', i->'vat', 'packaging', i->'packaging'
          )) order by n)
          from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) with ordinality as e(i, n)
        ), '[]'::jsonb)
      ) order by coalesce(o.paid_at, o.cancelled_at, greatest(o.created_at, coalesce(o.scheduled_for, o.created_at))))
      from public.orders o
      where (
        (
          not (p_exclude_open and o.paid_at is null and o.status in ('new', 'preparing', 'ready'))
          and coalesce(o.paid_at, o.cancelled_at, greatest(o.created_at, coalesce(o.scheduled_for, o.created_at))) >= p_from
          and (
            case when p_to_exclusive
              then coalesce(o.paid_at, o.cancelled_at, greatest(o.created_at, coalesce(o.scheduled_for, o.created_at))) < p_to
              else coalesce(o.paid_at, o.cancelled_at, greatest(o.created_at, coalesce(o.scheduled_for, o.created_at))) <= p_to
            end
          )
        )
        or (
          p_include_open
          and o.paid_at is null
          and o.status in ('new', 'preparing', 'ready')
          and (
            case when p_to_exclusive
              then greatest(o.created_at, coalesce(o.scheduled_for, o.created_at)) < p_to
              else greatest(o.created_at, coalesce(o.scheduled_for, o.created_at)) <= p_to
            end
          )
        )
      )
    ), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'order_id', d.order_id, 'kind', d.kind, 'status', d.status, 'total_grosze', d.total_grosze, 'created_at', d.created_at
      ) order by d.created_at)
      from public.order_documents d
      where d.created_at >= p_from and (case when p_to_exclusive then d.created_at < p_to else d.created_at <= p_to end)
    ), '[]'::jsonb)
  )
$function$;

REVOKE ALL ON FUNCTION public.day_report_rows(timestamp with time zone, timestamp with time zone, boolean, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.day_report_rows(timestamp with time zone, timestamp with time zone, boolean, boolean, boolean) TO service_role;

COMMIT;
