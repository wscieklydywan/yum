-- Count scheduled future orders in the business day they are scheduled for (not the day they were placed).
CREATE OR REPLACE FUNCTION public.day_report_rows(p_from timestamp with time zone, p_to timestamp with time zone, p_to_exclusive boolean DEFAULT false)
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
        'created_at', o.created_at, 'scheduled_for', o.scheduled_for,
        'items', coalesce((
          select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'quantity', i->'quantity', 'name', i->'name', 'unitPrice', i->'unitPrice', 'cancelled', i->'cancelled',
            'refunded', i->'refunded', 'vat', i->'vat', 'packaging', i->'packaging'
          )) order by n)
          from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) with ordinality as e(i, n)
        ), '[]'::jsonb)
      ) order by greatest(o.created_at, coalesce(o.scheduled_for, o.created_at)))
      from public.orders o
      where greatest(o.created_at, coalesce(o.scheduled_for, o.created_at)) >= p_from
        and (
          case when p_to_exclusive
            then greatest(o.created_at, coalesce(o.scheduled_for, o.created_at)) < p_to
            else greatest(o.created_at, coalesce(o.scheduled_for, o.created_at)) <= p_to
          end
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
