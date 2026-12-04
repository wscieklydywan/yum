-- Notifications and e-mail consent are separate challenges (50 + 50 Stars), so e-mail consent stays freely given.

alter table public.christmas_challenges drop constraint if exists christmas_challenges_verify_check;
alter table public.christmas_challenges add constraint christmas_challenges_verify_check
  check (verify in ('push','email','install','orders','game','gift','honor','advent','big_order','share'));

update public.christmas_challenges
set stars = 50,
    title = 'Włącz powiadomienia',
    description = 'Pierwszy dowiesz się o kuponach, bonusowych Stars i promocjach.'
where key = 'push';

insert into public.christmas_challenges (key, title, description, stars, verify, target, threshold, action, active, sort, stage, reward_title, reward_items)
values ('email', 'Zapisz się na maile', 'Zgoda na maile od Yummy z kuponami i promocjami. Wycofasz ją w każdej chwili.', 50, 'email', 1, 0, 'email', true, 15, 'start', null, '[]'::jsonb)
on conflict (key) do update set
  title = excluded.title, description = excluded.description, stars = excluded.stars,
  verify = excluded.verify, action = excluded.action, active = true, sort = excluded.sort, stage = excluded.stage;

create or replace function private.christmas_progress(uid uuid, c public.christmas_challenges, s public.christmas_settings)
returns integer
language plpgsql
stable security definer
set search_path to ''
as $$
begin
  if c.verify = 'push' then
    return case when exists (select 1 from public.public_push_subscriptions where user_id = uid) then 1 else 0 end;
  elsif c.verify = 'email' then
    return case when exists (select 1 from public.profiles where id = uid and email_marketing_consent) then 1 else 0 end;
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
