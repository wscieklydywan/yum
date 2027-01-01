-- Lightweight daily aggregated click/visit counter for ad campaigns.
-- Intentionally NOT linked to zz_analytics_version so campaign traffic never invalidates the analytics report cache.

create table if not exists public.ad_campaign_daily_clicks (
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  clicked_on date not null,
  clicks integer not null default 0 check (clicks >= 0),
  primary key (campaign_id, clicked_on)
);

alter table public.ad_campaign_daily_clicks enable row level security;

create or replace function public.record_campaign_click(p_campaign text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text := lower(trim(coalesce(p_campaign, '')));
  v_campaign_id uuid;
begin
  if v_slug !~ '^[a-z0-9_-]{1,80}$' then
    return false;
  end if;

  select id into v_campaign_id
  from public.ad_campaigns
  where lower(utm_campaign) = v_slug
  limit 1;

  if v_campaign_id is null then
    return false;
  end if;

  insert into public.ad_campaign_daily_clicks (campaign_id, clicked_on, clicks)
  values (v_campaign_id, (now() at time zone 'Europe/Warsaw')::date, 1)
  on conflict (campaign_id, clicked_on)
  do update set clicks = public.ad_campaign_daily_clicks.clicks + 1;

  return true;
end;
$$;

revoke all on function public.record_campaign_click(text) from public, anon, authenticated;
grant execute on function public.record_campaign_click(text) to service_role;
