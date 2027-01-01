-- When a POSNET service technician clears the printer's product database, the VAT locks it held are gone.
-- Recording that moment lets posnet_vat_floor ignore everything printed before it, so the
-- rate suffixes ("Sos czosnkowy 8%") stop being added on their own.
create table if not exists public.posnet_vat_resets (
  id uuid primary key default gen_random_uuid(),
  reset_at timestamptz not null default now(),
  note text not null default '',
  created_by uuid
);
alter table public.posnet_vat_resets enable row level security;

create or replace function public.posnet_vat_reset_at()
returns timestamptz
language sql
stable
set search_path = public
as $$
  select coalesce(max(reset_at), '-infinity'::timestamptz) from posnet_vat_resets;
$$;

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
      and coalesce(d.printed_at, d.created_at) > posnet_vat_reset_at()
      and x ? 'vatRate'
      and lower(regexp_replace(x->>'name', '[^[:alnum:].,%/]', '', 'g')) in (select k from wanted)
    group by 1
  )
  select w.n, s.r from wanted w join sold s using (k);
$$;

-- Receipt names printed for one menu product since the last reset: the plain name, its variants
-- ("Sztoser (Single)") and rate-suffixed copies ("Sos czosnkowy 8%"), with the lowest rate each was sold at.
create or replace function public.posnet_vat_history(p_name text)
returns table (name text, min_rate numeric, last_rate numeric, last_printed_at timestamptz)
language sql
stable
set search_path = public
as $$
  select x->>'name',
         min((x->>'vatRate')::numeric),
         (array_agg((x->>'vatRate')::numeric order by coalesce(d.printed_at, d.created_at) desc))[1],
         max(coalesce(d.printed_at, d.created_at))
  from order_documents d
  cross join jsonb_array_elements(d.payload->'lines') as x
  where d.kind = 'receipt'
    and d.status = 'printed'
    and coalesce(d.printed_at, d.created_at) > posnet_vat_reset_at()
    and x ? 'vatRate'
    and (x->>'name' = p_name or starts_with(x->>'name', p_name || ' (') or x->>'name' ~ ('^' || regexp_replace(p_name, '([\^$.|?*+()\[\]{}\\])', '\\\1', 'g') || '( \(.*\))? [0-9]+%$'))
  group by 1;
$$;

revoke all on function public.posnet_vat_reset_at() from public, anon, authenticated;
revoke all on function public.posnet_vat_floor(text[]) from public, anon, authenticated;
revoke all on function public.posnet_vat_history(text) from public, anon, authenticated;
grant execute on function public.posnet_vat_reset_at() to service_role;
grant execute on function public.posnet_vat_floor(text[]) to service_role;
grant execute on function public.posnet_vat_history(text) to service_role;
