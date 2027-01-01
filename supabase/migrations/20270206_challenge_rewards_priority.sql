-- Rewards favour what matters most to the business: the Facebook share and notifications
-- (one step: push permission bundled with e-mail marketing consent).

update public.christmas_challenges
set stars = 250
where key = 'share';

update public.christmas_challenges
set stars = 100,
    title = 'Włącz powiadomienia i maile',
    description = 'Powiadomienia push + zgoda na maile z kuponami i promocjami Yummy.'
where key = 'push';

create or replace function private.christmas_progress(uid uuid, c public.christmas_challenges, s public.christmas_settings)
returns integer
language plpgsql
stable security definer
set search_path to ''
as $$
begin
  if c.verify = 'push' then
    return case when exists (select 1 from public.public_push_subscriptions where user_id = uid)
      and exists (select 1 from public.profiles where id = uid and email_marketing_consent) then 1 else 0 end;
  elsif c.verify = 'install' then
    return case when exists (select 1 from public.app_installs where user_id = uid) then 1 else 0 end;
  elsif c.verify = 'orders' then
    return (select count(*) from public.orders o
      where o.customer_id = uid and o.status = 'handed_off'
        and o.created_at >= s.starts_at and o.created_at < s.ends_at)::int;
  elsif c.verify = 'big_order' then
    return (select count(*) from public.orders o
      where o.customer_id = uid and o.status = 'handed_off' and o.total >= c.threshold
        and o.created_at >= s.starts_at and o.created_at < s.ends_at)::int;
  elsif c.verify in ('game','gift') then
    return (select coalesce(max(score), 0) from public.christmas_games
      where user_id = uid and game = case when c.verify = 'gift' then 'gift' else 'stack' end
        and finished_at is not null and not flagged);
  elsif c.verify = 'advent' then
    return (select count(*) from public.advent_claims where user_id = uid)::int;
  elsif c.verify = 'share' then
    return case when exists (select 1 from public.christmas_share_reviews where user_id = uid and status = 'approved') then 1 else 0 end;
  end if;
  return 0;
end;
$$;

revoke all on function private.christmas_progress(uuid, public.christmas_challenges, public.christmas_settings) from public, anon, authenticated;
