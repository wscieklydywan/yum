-- Day reports, the Reports tab and Documentation used to page orders, documents and profiles 1000 rows at a time.
-- These return everything in one jsonb value (so PostgREST's max-rows limit cannot cut it short),
-- with order items trimmed to the fields the report actually reads.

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
        'discount', o.discount, 'delivery_fee', o.delivery_fee, 'total', o.total, 'created_at', o.created_at,
        'items', coalesce((
          select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'quantity', i->'quantity', 'name', i->'name', 'unitPrice', i->'unitPrice', 'cancelled', i->'cancelled',
            'refunded', i->'refunded', 'vat', i->'vat', 'packaging', i->'packaging'
          )) order by n)
          from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) with ordinality as e(i, n)
        ), '[]'::jsonb)
      ) order by o.created_at)
      from public.orders o
      where o.created_at >= p_from and (case when p_to_exclusive then o.created_at < p_to else o.created_at <= p_to end)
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

REVOKE ALL ON FUNCTION public.day_report_rows(timestamp with time zone, timestamp with time zone, boolean) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.day_report_rows(timestamp with time zone, timestamp with time zone, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.documentation_users()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'email', p.email, 'full_name', p.full_name, 'role', p.role, 'phone', p.phone,
    'points', p.points, 'status_points', p.status_points, 'created_at', p.created_at
  ) order by p.created_at), '[]'::jsonb)
  from public.profiles p
$function$;

REVOKE ALL ON FUNCTION public.documentation_users() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.documentation_users() TO service_role;
