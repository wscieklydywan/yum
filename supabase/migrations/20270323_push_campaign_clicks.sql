-- Track notification clicks on customer Web Push campaigns sent from /warsztat.
alter table public.customer_push_campaigns
  add column if not exists clicked_count integer not null default 0;

create or replace function public.increment_push_campaign_click(p_campaign_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.customer_push_campaigns
  set clicked_count = clicked_count + 1
  where id = p_campaign_id;
end;
$$;

revoke all on function public.increment_push_campaign_click(uuid) from public, anon, authenticated;
grant execute on function public.increment_push_campaign_click(uuid) to service_role;
