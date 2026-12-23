-- POSNET remembers the lowest PTU rate a product name was sold at and rejects that name at a
-- higher rate (error 2106 "Towar zablokowany"). This returns, for each requested receipt name,
-- the lowest rate it was ever printed at. Names are compared the way POSNET does: only
-- alphanumerics, dot, comma, percent and slash count; case is ignored.
create or replace function public.posnet_vat_floor(p_names text[])
returns table (name text, rate numeric)
language sql
stable
set search_path = public
as $$
  with wanted as (
    select distinct n, lower(regexp_replace(n, '[^[:alnum:].,%/]', '', 'g')) as k
    from unnest(p_names) as n
  ),
  sold as (
    select lower(regexp_replace(x->>'name', '[^[:alnum:].,%/]', '', 'g')) as k, min((x->>'vatRate')::numeric) as r
    from order_documents d
    cross join jsonb_array_elements(d.payload->'lines') as x
    where d.kind = 'receipt'
      and d.status = 'printed'
      and x ? 'vatRate'
      and lower(regexp_replace(x->>'name', '[^[:alnum:].,%/]', '', 'g')) in (select k from wanted)
    group by 1
  )
  select w.n, s.r from wanted w join sold s using (k);
$$;

revoke all on function public.posnet_vat_floor(text[]) from public, anon, authenticated;
grant execute on function public.posnet_vat_floor(text[]) to service_role;
