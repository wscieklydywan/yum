-- Święta v2: nagrody ułożone pod ekonomię lokalu (1 zł = 1 Star, 1 Star ≈ 0,08 zł w menu ≈ 0,024 zł surowca),
-- wyzwania z kuponem na produkt (wymuszają kolejną wizytę), nowe typy wyzwań, statystyki dla warsztatu.

-- 1. Wyzwania: kupon zamiast/obok Stars, próg kwoty zamówienia, nowe typy weryfikacji.
alter table public.christmas_challenges drop constraint if exists christmas_challenges_stars_check;
alter table public.christmas_challenges add constraint christmas_challenges_stars_check check (stars >= 0);
alter table public.christmas_challenges drop constraint if exists christmas_challenges_verify_check;
alter table public.christmas_challenges add constraint christmas_challenges_verify_check
  check (verify in ('push','install','orders','game','honor','advent','big_order'));
alter table public.christmas_challenges add column if not exists threshold numeric not null default 0;
alter table public.christmas_challenges add column if not exists reward_title text;
alter table public.christmas_challenges add column if not exists reward_items jsonb not null default '[]'::jsonb;
alter table public.christmas_challenges add column if not exists stage text not null default 'start'
  check (stage in ('start','game','order'));

alter table public.christmas_challenge_claims add column if not exists code text;

-- 2. Ustawienia: ważność kuponów z wyzwań (dni po końcu wydarzenia – kupony pracują w styczniu, gdy ruch spada).
alter table public.christmas_settings add column if not exists coupon_days integer not null default 21
  check (coupon_days between 1 and 90);

-- 3. Nagrody rankingu – wyłącznie realne pozycje z menu (stare nazwy nie istniały w karcie).
update public.christmas_settings set
  prizes = '[
    {"place":1,"title":"Świąteczna uczta dla dwóch","short":"Uczta dla dwóch","items":[
      {"name":"SUPER SER Smash","quantity":2,"product_id":"a6fb0261-aea8-11f1-8d3d-525400080621"},
      {"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"},
      {"name":"SERKI MOZZARELLA","quantity":1,"product_id":"cc546aea-6bd0-11eb-bdef-525400080521"},
      {"name":"PEPSI","quantity":2,"product_id":"ecd9ece3-6bd0-11eb-bdef-525400080521","choice":true}]},
    {"place":2,"title":"VICE Zestaw + Milkshake","short":"Zestaw + shake","items":[
      {"name":"VICE Zestaw","quantity":1,"product_id":"vice-zestaw-ce50db"},
      {"name":"Milkshake Kinder Bueno","quantity":1,"product_id":"f6933aef-cd99-11ee-8fee-525400080621","choice":true}]},
    {"place":3,"title":"Burger SUPER SER Smash + frytki","short":"Burger + frytki","items":[
      {"name":"SUPER SER Smash","quantity":1,"product_id":"a6fb0261-aea8-11f1-8d3d-525400080621"},
      {"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"}]}
  ]'::jsonb,
  runner_up_stars = 200,
  updated_at = now()
where id = 1 and finalized_at is null;

-- 4. Plan wyzwań: 3 etapy – rozgrzewka (tanie, budują kanały), gra (zaangażowanie), zamówienia (kupon = kolejna wizyta).
update public.christmas_challenges set stage = 'start', sort = 10, stars = 50,
  title = 'Włącz powiadomienia', description = 'Pierwszy dowiesz się o nowym okienku kalendarza i promocjach.' where key = 'push';
update public.christmas_challenges set stage = 'start', sort = 20, stars = 50,
  title = 'Dodaj Yummy na ekran', description = 'Zainstaluj Yummy Club – gra i kupony zawsze pod ręką.' where key = 'install';
update public.christmas_challenges set stage = 'start', sort = 30, stars = 30 where key = 'share';
update public.christmas_challenges set stage = 'game', sort = 50, stars = 20 where key = 'game_10';
update public.christmas_challenges set stage = 'game', sort = 60, stars = 40 where key = 'game_25';
update public.christmas_challenges set stage = 'game', sort = 70, stars = 80 where key = 'game_50';
update public.christmas_challenges set stage = 'order', sort = 80, stars = 100,
  title = 'Pierwsze świąteczne zamówienie', description = 'Odbierz zamówienie w Yummy w trakcie wydarzenia (zalogowany).' where key = 'order_1';
update public.christmas_challenges set stage = 'order', sort = 100, stars = 0,
  title = 'Trzy razy Yummy', description = 'Odbierz 3 zamówienia w trakcie wydarzenia.',
  reward_title = 'Milkshake gratis',
  reward_items = '[{"name":"Milkshake Kinder Bueno","quantity":1,"product_id":"f6933aef-cd99-11ee-8fee-525400080621","choice":true}]'::jsonb
  where key = 'order_3';
update public.christmas_challenges set stage = 'start', sort = 200 where key = 'review';

insert into public.christmas_challenges (key, title, description, stars, verify, target, threshold, action, active, sort, stage, reward_title, reward_items) values
  ('advent_7', 'Otwórz 7 okienek', 'Zajrzyj do kalendarza adwentowego przez 7 dni.', 70, 'advent', 7, 0, 'game', true, 40, 'start', null, '[]'::jsonb),
  ('big_order', 'Świąteczna uczta', 'Złóż jedno zamówienie za min. 100 zł (zalogowany).', 0, 'big_order', 1, 100, 'order', true, 90, 'order',
    'Krążki cebulowe gratis', '[{"name":"KRĄŻKI CEBULOWE","quantity":1,"product_id":"aa6195d2-6bd0-11eb-bdef-525400080521"}]'::jsonb),
  ('order_5', 'Świąteczny bywalec', 'Odbierz 5 zamówień w trakcie wydarzenia.', 0, 'orders', 5, 0, 'order', true, 110, 'order',
    'Burger SUPER SER Smash gratis', '[{"name":"SUPER SER Smash","quantity":1,"product_id":"a6fb0261-aea8-11f1-8d3d-525400080621"}]'::jsonb)
on conflict (key) do nothing;

-- 5. Postęp – nowe typy.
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
  elsif c.verify = 'game' then
    return (select coalesce(max(score), 0) from public.christmas_games
      where user_id = uid and finished_at is not null and not flagged);
  elsif c.verify = 'advent' then
    return (select count(*) from public.advent_claims where user_id = uid)::int;
  end if;
  return 0;
end;
$$;
revoke all on function private.christmas_progress(uuid, public.christmas_challenges, public.christmas_settings) from public, anon, authenticated;

create or replace function public.christmas_challenges_state()
returns json language plpgsql stable security definer set search_path = '' as $$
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
        'claimed', exists (select 1 from public.christmas_challenge_claims cc where cc.user_id = uid and cc.key = c.key)
      ) order by c.sort)
      from public.christmas_challenges c where c.active
    ), '[]'::json)
  );
end;
$$;

create or replace function public.christmas_claim(p_key text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s public.christmas_settings;
  c public.christmas_challenges;
  new_points integer;
  new_code text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into s from public.christmas_settings where id = 1;
  if now() < s.starts_at or now() >= s.ends_at then raise exception 'event_inactive' using errcode = 'P0001'; end if;

  select * into c from public.christmas_challenges where key = p_key and active;
  if not found then raise exception 'challenge_missing' using errcode = 'P0002'; end if;

  perform 1 from public.profiles where id = uid and role = 'klient' for update;
  if not found then raise exception 'profile_missing' using errcode = 'P0002'; end if;

  if exists (select 1 from public.christmas_challenge_claims where user_id = uid and key = p_key) then
    raise exception 'already_claimed' using errcode = 'P0001';
  end if;
  if c.verify <> 'honor' and private.christmas_progress(uid, c, s) < c.target then
    raise exception 'not_completed' using errcode = 'P0001';
  end if;

  if jsonb_array_length(c.reward_items) > 0 then
    loop
      new_code := 'ELF-' || upper(substr(md5(gen_random_uuid()::text), 1, 5));
      exit when not exists (select 1 from public.reward_redemptions where code = new_code);
    end loop;
    insert into public.reward_redemptions (user_id, reward, cost, code, items, expires_at)
    values (uid, 'Święta: ' || coalesce(c.reward_title, c.title), 0, new_code, c.reward_items,
      greatest(s.ends_at, now()) + make_interval(days => s.coupon_days));
  end if;

  insert into public.christmas_challenge_claims (user_id, key, stars, code) values (uid, p_key, c.stars, new_code);
  if c.stars > 0 then
    update public.profiles set points = points + c.stars where id = uid returning points into new_points;
    insert into public.point_transactions (user_id, amount, kind, note) values (uid, c.stars, 'challenge', 'Wyzwanie: ' || c.title);
  else
    select points into new_points from public.profiles where id = uid;
  end if;

  return json_build_object('key', p_key, 'stars', c.stars, 'points', new_points, 'code', new_code, 'reward', c.reward_title);
end;
$$;
revoke all on function public.christmas_claim(text) from public, anon;
grant execute on function public.christmas_claim(text) to authenticated;
grant execute on function public.christmas_challenges_state() to anon, authenticated;

-- 6. Statystyki dla warsztatu (tylko service role).
create or replace function public.christmas_admin_stats()
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  s public.christmas_settings;
  today_start timestamptz := date_trunc('day', now() at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw';
  result json;
begin
  select * into s from public.christmas_settings where id = 1;
  with
  finished as (select * from public.christmas_games where finished_at is not null),
  best as (select user_id, max(score) filter (where not flagged) score from finished group by user_id),
  participants as (
    select user_id from finished union select user_id from public.christmas_challenge_claims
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
    'today_games', (select count(*) from finished where finished_at >= today_start),
    'today_players', (select count(distinct user_id) from finished where finished_at >= today_start),
    'flagged', (select count(*) from finished where flagged),
    'avg_best', (select coalesce(round(avg(score)::numeric, 1), 0) from best where score is not null),
    'median_best', (select coalesce(percentile_cont(0.5) within group (order by score), 0) from best where score is not null),
    'top_score', (select coalesce(max(score), 0) from best),
    'games_per_player', (select case when count(distinct user_id) = 0 then 0 else round(count(*)::numeric / count(distinct user_id), 1) end from finished),
    'buckets', json_build_array(
      json_build_object('label', '0–9', 'count', (select count(*) from best where coalesce(score, 0) < 10)),
      json_build_object('label', '10–24', 'count', (select count(*) from best where score between 10 and 24)),
      json_build_object('label', '25–49', 'count', (select count(*) from best where score between 25 and 49)),
      json_build_object('label', '50+', 'count', (select count(*) from best where score >= 50))
    ),
    'daily', coalesce((
      select json_agg(json_build_object('day', d.day, 'games', d.games, 'players', d.players) order by d.day)
      from (
        select (finished_at at time zone 'Europe/Warsaw')::date as day, count(*) games, count(distinct user_id) players
        from finished where finished_at >= now() - interval '30 days' group by 1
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
