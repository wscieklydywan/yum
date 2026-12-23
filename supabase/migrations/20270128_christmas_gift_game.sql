-- Święta v3: druga minigra „Łap Prezenty” liczy się w zadaniach (bez rankingu = bez dodatkowych kosztów nagród),
-- osobne limity anty-cheat, statystyki obu gier w warsztacie.

-- 1. Rodzaj gry: stack = Świąteczny Burger (ranking), gift = Łap Prezenty (zadania).
alter table public.christmas_games add column if not exists game text not null default 'stack';
alter table public.christmas_games drop constraint if exists christmas_games_game_check;
alter table public.christmas_games add constraint christmas_games_game_check check (game in ('stack','gift'));
drop index if exists public.christmas_games_rank_idx;
create index if not exists christmas_games_rank_idx on public.christmas_games (game, score desc, finished_at) where finished_at is not null and not flagged;

alter table public.christmas_settings add column if not exists gift_max_score integer not null default 5000;
alter table public.christmas_settings add column if not exists gift_max_score_per_second numeric not null default 8;

alter table public.christmas_challenges drop constraint if exists christmas_challenges_verify_check;
alter table public.christmas_challenges add constraint christmas_challenges_verify_check
  check (verify in ('push','install','orders','game','gift','honor','advent','big_order'));

-- 2. Zadania do Łap Prezenty: dwa progi za Stars (koszt ~0,5–1 zł surowca), trzeci = napój gratis (wymaga wizyty).
insert into public.christmas_challenges (key, title, description, stars, verify, target, threshold, action, active, sort, stage, reward_title, reward_items) values
  ('gift_50', 'Pomocnik Mikołaja', 'Zdobądź 50 punktów w grze Łap Prezenty.', 20, 'gift', 50, 0, 'game', true, 72, 'game', null, '[]'::jsonb),
  ('gift_150', 'Elf na medal', 'Zdobądź 150 punktów w grze Łap Prezenty.', 40, 'gift', 150, 0, 'game', true, 74, 'game', null, '[]'::jsonb),
  ('gift_300', 'Król prezentów', 'Zdobądź 300 punktów w grze Łap Prezenty.', 0, 'gift', 300, 0, 'game', true, 76, 'game',
    'Pepsi gratis', '[{"name":"PEPSI","quantity":1,"product_id":"ecd9ece3-6bd0-11eb-bdef-525400080521","choice":true}]'::jsonb)
on conflict (key) do nothing;

-- 3. Ranking tylko z Świątecznego Burgera.
create or replace function private.christmas_ranked()
returns table (user_id uuid, score integer, rank bigint, name text)
language sql stable security definer set search_path = '' as $$
  with best as (
    select distinct on (g.user_id) g.user_id, g.score, g.finished_at
    from public.christmas_games g
    where g.game = 'stack' and g.finished_at is not null and not g.flagged and g.score > 0
    order by g.user_id, g.score desc, g.finished_at asc
  )
  select b.user_id, b.score, row_number() over (order by b.score desc, b.finished_at asc), private.halloween_display_name(p.full_name)
  from best b join public.profiles p on p.id = b.user_id;
$$;

create or replace function public.christmas_state()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s record;
  my record;
begin
  select * into s from public.christmas_settings where id = 1;
  select r.rank, r.score into my from private.christmas_ranked() r where r.user_id = uid;
  return json_build_object(
    'active', now() >= s.starts_at and now() < s.ends_at,
    'upcoming', now() < s.starts_at,
    'ended', now() >= s.ends_at,
    'finalized', s.finalized_at is not null,
    'starts_at', s.starts_at,
    'ends_at', s.ends_at,
    'runner_up_stars', s.runner_up_stars,
    'prizes', (select coalesce(json_agg(json_build_object('place', p->>'place', 'title', p->>'title', 'short', p->>'short') order by (p->>'place')::int), '[]'::json) from jsonb_array_elements(s.prizes) p),
    'best_score', coalesce(my.score, 0),
    'rank', my.rank,
    'games', (select count(*) from public.christmas_games where user_id = uid and game = 'stack' and finished_at is not null),
    'gift_best', (select coalesce(max(score), 0) from public.christmas_games where user_id = uid and game = 'gift' and finished_at is not null and not flagged),
    'gift_games', (select count(*) from public.christmas_games where user_id = uid and game = 'gift' and finished_at is not null)
  );
end;
$$;

drop function if exists public.christmas_start_game();
create or replace function public.christmas_start_game(p_game text default 'stack')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s record;
  game_id uuid;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_game not in ('stack','gift') then raise exception 'game_not_found' using errcode = 'P0002'; end if;
  select * into s from public.christmas_settings where id = 1;
  if now() < s.starts_at or now() >= s.ends_at then raise exception 'event_inactive' using errcode = 'P0001'; end if;

  perform 1 from public.profiles where id = uid and role = 'klient' for update;
  if not found then raise exception 'profile_missing' using errcode = 'P0002'; end if;

  if exists (select 1 from public.christmas_games where user_id = uid and started_at > now() - interval '2 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;

  insert into public.christmas_games (user_id, game) values (uid, p_game) returning id into game_id;
  return game_id;
end;
$$;

create or replace function public.christmas_finish_game(p_game uuid, p_score integer, p_perfects integer default 0)
returns json language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s record;
  gm record;
  seconds double precision;
  is_flagged boolean := false;
  prev_best integer;
  max_score integer;
  max_rate numeric;
  my record;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into s from public.christmas_settings where id = 1;

  select * into gm from public.christmas_games where id = p_game and user_id = uid for update;
  if not found then raise exception 'game_not_found' using errcode = 'P0002'; end if;
  if gm.finished_at is not null then raise exception 'game_finished' using errcode = 'P0001'; end if;

  if gm.game = 'gift' then
    max_score := s.gift_max_score; max_rate := s.gift_max_score_per_second;
  else
    max_score := s.max_score; max_rate := s.max_score_per_second;
  end if;

  select coalesce(max(score), 0) into prev_best from public.christmas_games
  where user_id = uid and game = gm.game and finished_at is not null and not flagged;

  seconds := extract(epoch from now() - gm.started_at);
  if p_score is null or p_score < 0 or p_score > max_score
     or coalesce(p_perfects, 0) < 0 or (gm.game = 'stack' and coalesce(p_perfects, 0) > p_score)
     or (p_score > 0 and seconds < s.min_seconds)
     or seconds > s.max_seconds
     or p_score > seconds * max_rate
     or now() >= s.ends_at + interval '5 minutes' then
    is_flagged := true;
  end if;

  update public.christmas_games
  set finished_at = now(), score = case when is_flagged then 0 else p_score end,
      perfects = case when is_flagged then 0 else coalesce(p_perfects, 0) end, flagged = is_flagged
  where id = p_game;

  select r.rank, r.score into my from private.christmas_ranked() r where r.user_id = uid;
  return json_build_object(
    'score', case when is_flagged then 0 else p_score end,
    'flagged', is_flagged,
    'best_score', case when gm.game = 'gift' then greatest(prev_best, case when is_flagged then 0 else p_score end) else coalesce(my.score, 0) end,
    'record', not is_flagged and p_score > prev_best,
    'rank', case when gm.game = 'gift' then null else my.rank end
  );
end;
$$;

revoke all on function public.christmas_start_game(text), public.christmas_finish_game(uuid, integer, integer) from public, anon;
grant execute on function public.christmas_start_game(text), public.christmas_finish_game(uuid, integer, integer) to authenticated;

-- 4. Postęp: game = rekord w Świątecznym Burgerze, gift = rekord w Łap Prezenty.
create or replace function private.christmas_progress(uid uuid, c public.christmas_challenges, s public.christmas_settings)
returns integer language plpgsql stable security definer set search_path = '' as $$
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
  end if;
  return 0;
end;
$$;
revoke all on function private.christmas_progress(uuid, public.christmas_challenges, public.christmas_settings) from public, anon, authenticated;

-- 5. Statystyki warsztatu: Świąteczny Burger + Łap Prezenty osobno, aktywni w zadaniach, lejek.
create or replace function public.christmas_admin_stats()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  s public.christmas_settings;
  today_start timestamptz := date_trunc('day', now() at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw';
  result json;
begin
  select * into s from public.christmas_settings where id = 1;
  with
  all_finished as (select * from public.christmas_games where finished_at is not null),
  finished as (select * from all_finished where game = 'stack'),
  gift as (select * from all_finished where game = 'gift'),
  best as (select user_id, max(score) filter (where not flagged) score from finished group by user_id),
  gift_best as (select user_id, max(score) filter (where not flagged) score from gift group by user_id),
  participants as (
    select user_id from all_finished union select user_id from public.christmas_challenge_claims
  ),
  ev_orders as (
    select o.customer_id, o.total from public.orders o
    where o.status = 'handed_off' and o.customer_id is not null and o.created_at >= s.starts_at and o.created_at < least(s.ends_at, now())
  ),
  club as (select id from public.profiles where role = 'klient'),
  per_challenge as (
    select c.key, c.title, c.stars, c.reward_title, c.reward_items, c.active, c.stage, c.verify, c.target, c.threshold, c.sort,
      (select count(*) from club u where private.christmas_progress(u.id, c, s) >= c.target and c.verify <> 'honor') completed,
      (select count(*) from public.christmas_challenge_claims cc where cc.key = c.key) claimed,
      (select coalesce(sum(cc.stars), 0) from public.christmas_challenge_claims cc where cc.key = c.key) stars_issued,
      (select count(*) from public.christmas_challenge_claims cc where cc.key = c.key and cc.code is not null) coupons,
      (select count(*) from public.christmas_challenge_claims cc join public.reward_redemptions r on r.code = cc.code
        where cc.key = c.key and r.status = 'used') coupons_used
    from public.christmas_challenges c
  )
  select json_build_object(
    'players', (select count(*) from best),
    'games', (select count(*) from finished),
    'today_games', (select count(*) from all_finished where finished_at >= today_start),
    'today_players', (select count(distinct user_id) from all_finished where finished_at >= today_start),
    'flagged', (select count(*) from all_finished where flagged),
    'avg_best', (select coalesce(round(avg(score)::numeric, 1), 0) from best where score is not null),
    'median_best', (select coalesce(percentile_cont(0.5) within group (order by score), 0) from best where score is not null),
    'top_score', (select coalesce(max(score), 0) from best),
    'games_per_player', (select case when count(distinct user_id) = 0 then 0 else round(count(*)::numeric / count(distinct user_id), 1) end from finished),
    'gift', json_build_object(
      'players', (select count(*) from gift_best),
      'games', (select count(*) from gift),
      'median_best', (select coalesce(percentile_cont(0.5) within group (order by score), 0) from gift_best where score is not null),
      'top_score', (select coalesce(max(score), 0) from gift_best),
      'games_per_player', (select case when count(distinct user_id) = 0 then 0 else round(count(*)::numeric / count(distinct user_id), 1) end from gift)
    ),
    'both_games_players', (select count(*) from best b join gift_best g using (user_id)),
    'buckets', json_build_array(
      json_build_object('label', '0–9', 'count', (select count(*) from best where coalesce(score, 0) < 10)),
      json_build_object('label', '10–24', 'count', (select count(*) from best where score between 10 and 24)),
      json_build_object('label', '25–49', 'count', (select count(*) from best where score between 25 and 49)),
      json_build_object('label', '50+', 'count', (select count(*) from best where score >= 50))
    ),
    'daily', coalesce((
      select json_agg(json_build_object('day', d.day, 'games', d.games, 'gift_games', d.gift_games, 'players', d.players) order by d.day)
      from (
        select (finished_at at time zone 'Europe/Warsaw')::date as day,
          count(*) filter (where game = 'stack') games, count(*) filter (where game = 'gift') gift_games, count(distinct user_id) players
        from all_finished where finished_at >= now() - interval '30 days' group by 1
      ) d
    ), '[]'::json),
    'challenges', coalesce((
      select json_agg(json_build_object(
        'key', p.key, 'title', p.title, 'stars', p.stars, 'reward_title', p.reward_title, 'reward_items', p.reward_items,
        'active', p.active, 'stage', p.stage, 'verify', p.verify, 'target', p.target, 'threshold', p.threshold,
        'completed', greatest(p.completed, p.claimed), 'claimed', p.claimed, 'stars_issued', p.stars_issued,
        'coupons', p.coupons, 'coupons_used', p.coupons_used
      ) order by p.sort) from per_challenge p
    ), '[]'::json),
    'claimers', (select count(distinct user_id) from public.christmas_challenge_claims),
    'participants', (select count(*) from participants),
    'club_members', (select count(*) from club),
    'participant_orders', (select count(*) from ev_orders o where o.customer_id in (select user_id from participants)),
    'participant_revenue', (select coalesce(sum(o.total), 0) from ev_orders o where o.customer_id in (select user_id from participants)),
    'other_orders', (select count(*) from ev_orders o where o.customer_id not in (select user_id from participants)),
    'other_customers', (select count(*) from club where id not in (select user_id from participants)),
    'leaderboard', coalesce((select json_agg(json_build_object('rank', r.rank, 'name', r.name, 'score', r.score) order by r.rank)
      from private.christmas_ranked() r where r.rank <= 10), '[]'::json)
  ) into result;
  return result;
end;
$$;
revoke all on function public.christmas_admin_stats() from public, anon, authenticated;
grant execute on function public.christmas_admin_stats() to service_role;
