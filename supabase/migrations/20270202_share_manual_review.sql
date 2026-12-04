-- Facebook share task: the customer submits after sharing, staff approve or reject in the workshop.
-- Link visits stay as evidence shown next to each submission.

create table if not exists public.christmas_share_reviews (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null
);

alter table public.christmas_share_reviews enable row level security;

drop policy if exists "own share review" on public.christmas_share_reviews;
create policy "own share review" on public.christmas_share_reviews for select to authenticated using (user_id = auth.uid());

create or replace function public.christmas_share_submit()
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  s public.christmas_settings;
  current_status text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into s from public.christmas_settings where id = 1;
  if now() < s.starts_at or now() >= s.ends_at then raise exception 'event_inactive' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.christmas_share_links where user_id = uid) then
    raise exception 'not_completed' using errcode = 'P0001';
  end if;

  select status into current_status from public.christmas_share_reviews where user_id = uid;
  if current_status in ('pending','approved') then return current_status; end if;

  insert into public.christmas_share_reviews (user_id, status, submitted_at)
  values (uid, 'pending', now())
  on conflict (user_id) do update set status = 'pending', submitted_at = now(), reviewed_at = null, reviewed_by = null;
  return 'pending';
end;
$$;

revoke all on function public.christmas_share_submit() from public, anon;
grant execute on function public.christmas_share_submit() to authenticated;

update public.christmas_challenges
set target = 1,
    description = 'Udostępnij swój link na Facebooku. Sprawdzimy udostępnienie i dodamy Stars.'
where key = 'share';

create or replace function private.christmas_progress(uid uuid, c public.christmas_challenges, s public.christmas_settings)
returns integer
language plpgsql
stable security definer
set search_path to ''
as $$
begin
  if c.verify = 'push' then
    return case when exists (select 1 from public.public_push_subscriptions where user_id = uid) then 1 else 0 end;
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

create or replace function public.christmas_challenges_state()
returns json
language plpgsql
stable security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  s public.christmas_settings;
begin
  select * into s from public.christmas_settings where id = 1;
  return json_build_object(
    'active', now() >= s.starts_at and now() < s.ends_at,
    'starts_at', s.starts_at,
    'ends_at', s.ends_at,
    'coupon_until', s.ends_at + make_interval(days => s.coupon_days),
    'items', coalesce((
      select json_agg(json_build_object(
        'key', c.key, 'title', c.title, 'description', c.description, 'stars', c.stars,
        'verify', c.verify, 'target', c.target, 'threshold', c.threshold, 'action', c.action, 'stage', c.stage,
        'reward_title', c.reward_title,
        'progress', case when uid is null then 0 else least(c.target, private.christmas_progress(uid, c, s)) end,
        'claimed', exists (select 1 from public.christmas_challenge_claims cc where cc.user_id = uid and cc.key = c.key),
        'review', case when c.verify = 'share' and uid is not null
          then (select r.status from public.christmas_share_reviews r where r.user_id = uid) end
      ) order by c.sort)
      from public.christmas_challenges c where c.active
    ), '[]'::json)
  );
end;
$$;

grant execute on function public.christmas_challenges_state() to anon, authenticated;
