-- Świąteczne wydarzenie: ranking gry „Świąteczny Burger” (bez limitu gier) + wyzwania za Stars.
-- Migracja wyłącznie dodaje nowe obiekty; jedyna zmiana istniejących to rozszerzenie listy rodzajów transakcji.

alter table public.point_transactions drop constraint if exists point_transactions_kind_check;
alter table public.point_transactions add constraint point_transactions_kind_check
  check (kind = any (array['spin','spin_cost','staff','redeem','promo','purchase','refund','game','advent','payment','challenge']));

create table if not exists public.christmas_settings (
  id integer primary key default 1 check (id = 1),
  starts_at timestamptz not null default '2026-12-01 00:00 Europe/Warsaw',
  ends_at timestamptz not null default '2026-12-27 00:00 Europe/Warsaw',
  min_seconds integer not null default 3,
  max_seconds integer not null default 1800,
  max_score_per_second numeric not null default 2,
  max_score integer not null default 400,
  prizes jsonb not null default '[]'::jsonb,
  runner_up_stars integer not null default 100,
  finalized_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.christmas_settings (id, prizes) values (1, '[
  {"place":1,"title":"Zestaw dla dwóch","short":"Zestaw dla dwóch","items":[{"name":"Burger Classic","quantity":2},{"name":"Frytki duże","quantity":1},{"name":"KRĄŻKI CEBULOWE","quantity":1},{"name":"Napój 0,5 l","quantity":2}]},
  {"place":2,"title":"Burger SERTASTIC gratis","short":"Burger gratis","items":[{"name":"SERTASTIC","quantity":1}]},
  {"place":3,"title":"Frytki i napój gratis","short":"Frytki i napój","items":[{"name":"FRYTKI CIENKIE","quantity":1},{"name":"Napój 0,5 l","quantity":1}]}
]'::jsonb) on conflict (id) do nothing;

create table if not exists public.christmas_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score integer not null default 0,
  perfects integer not null default 0,
  flagged boolean not null default false
);
create index if not exists christmas_games_user_idx on public.christmas_games (user_id, started_at desc);
create index if not exists christmas_games_rank_idx on public.christmas_games (score desc, finished_at) where finished_at is not null and not flagged;

create table if not exists public.christmas_challenges (
  key text primary key,
  title text not null,
  description text not null,
  stars integer not null check (stars > 0),
  -- auto: baza sama sprawdza warunek; honor: klient potwierdza wykonanie (jednorazowo).
  verify text not null check (verify in ('push','install','orders','game','honor')),
  target integer not null default 1,
  action text,
  active boolean not null default true,
  sort integer not null default 0
);

insert into public.christmas_challenges (key, title, description, stars, verify, target, action, active, sort) values
  ('push',     'Włącz powiadomienia',        'Dowiaduj się pierwszy o promocjach i statusie zamówienia.', 50,  'push',    1,  'push',    true, 10),
  ('install',  'Dodaj Yummy na ekran',        'Zainstaluj aplikację Yummy Club na telefonie.',              50,  'install', 1,  'install', true, 20),
  ('share',    'Poleć Yummy znajomym',        'Wyślij link do Yummy Club komuś, kto lubi dobre burgery.',   30,  'honor',   1,  'share',   true, 30),
  ('game_10',  'Burger na 10 pięter',         'Ułóż 10 warstw w Świątecznym Burgerze.',                     20,  'game',    10, 'game',    true, 40),
  ('game_25',  'Burger na 25 pięter',         'Ułóż 25 warstw w Świątecznym Burgerze.',                     40,  'game',    25, 'game',    true, 50),
  ('game_50',  'Mistrz stosu',                'Ułóż 50 warstw w Świątecznym Burgerze.',                     80,  'game',    50, 'game',    true, 60),
  ('order_1',  'Świąteczne zamówienie',       'Odbierz zamówienie w Yummy w grudniu (zalogowany).',         100, 'orders',  1,  'order',   true, 70),
  ('order_3',  'Trzy razy Yummy',             'Odbierz 3 zamówienia w trakcie wydarzenia.',                 250, 'orders',  3,  'order',   true, 80),
  -- Wyłączone domyślnie: regulamin Google zabrania nagradzania za opinie (ryzyko usunięcia opinii / blokady wizytówki).
  ('review',   'Zostaw opinię w Google',      'Napisz szczerą opinię o Yummy na naszej wizytówce Google.',  100, 'honor',   1,  'review',  false, 90)
on conflict (key) do nothing;

create table if not exists public.christmas_challenge_claims (
  user_id uuid not null references public.profiles(id) on delete cascade,
  key text not null references public.christmas_challenges(key) on delete cascade,
  stars integer not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, key)
);

create table if not exists public.christmas_winners (
  place integer primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  score integer not null,
  prize text not null,
  stars integer not null default 0,
  code text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.christmas_settings enable row level security;
alter table public.christmas_games enable row level security;
alter table public.christmas_challenges enable row level security;
alter table public.christmas_challenge_claims enable row level security;
alter table public.christmas_winners enable row level security;
-- Brak polityk = brak bezpośredniego dostępu; wszystko idzie przez funkcje security definer.
revoke all on public.christmas_settings, public.christmas_games, public.christmas_challenges, public.christmas_challenge_claims, public.christmas_winners from anon, authenticated;

create or replace function private.christmas_ranked()
returns table (user_id uuid, score integer, rank bigint, name text)
language sql stable security definer set search_path = '' as $$
  with best as (
    select distinct on (g.user_id) g.user_id, g.score, g.finished_at
    from public.christmas_games g
    where g.finished_at is not null and not g.flagged and g.score > 0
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
    'games', (select count(*) from public.christmas_games where user_id = uid and finished_at is not null)
  );
end;
$$;

create or replace function public.christmas_start_game()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s record;
  game_id uuid;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into s from public.christmas_settings where id = 1;
  if now() < s.starts_at or now() >= s.ends_at then raise exception 'event_inactive' using errcode = 'P0001'; end if;

  perform 1 from public.profiles where id = uid and role = 'klient' for update;
  if not found then raise exception 'profile_missing' using errcode = 'P0002'; end if;

  -- Bez limitu gier, ale bez spamowania startów (ochrona bazy).
  if exists (select 1 from public.christmas_games where user_id = uid and started_at > now() - interval '2 seconds') then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;

  insert into public.christmas_games (user_id) values (uid) returning id into game_id;
  return game_id;
end;
$$;

create or replace function public.christmas_finish_game(p_game uuid, p_score integer, p_perfects integer default 0)
returns json language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s record;
  game record;
  seconds double precision;
  is_flagged boolean := false;
  prev_best integer;
  my record;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into s from public.christmas_settings where id = 1;

  select * into game from public.christmas_games where id = p_game and user_id = uid for update;
  if not found then raise exception 'game_not_found' using errcode = 'P0002'; end if;
  if game.finished_at is not null then raise exception 'game_finished' using errcode = 'P0001'; end if;

  select coalesce(max(score), 0) into prev_best from public.christmas_games
  where user_id = uid and finished_at is not null and not flagged;

  seconds := extract(epoch from now() - game.started_at);
  if p_score is null or p_score < 0 or p_score > s.max_score
     or coalesce(p_perfects, 0) < 0 or coalesce(p_perfects, 0) > p_score
     or (p_score > 0 and seconds < s.min_seconds)
     or seconds > s.max_seconds
     or p_score > seconds * s.max_score_per_second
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
    'best_score', coalesce(my.score, 0),
    'record', not is_flagged and p_score > prev_best,
    'rank', my.rank
  );
end;
$$;

create or replace function public.christmas_leaderboard()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'top', coalesce((select json_agg(json_build_object('rank', r.rank, 'name', r.name, 'score', r.score, 'me', r.user_id = auth.uid()) order by r.rank)
      from private.christmas_ranked() r where r.rank <= 10), '[]'::json),
    'me', (select json_build_object('rank', r.rank, 'name', r.name, 'score', r.score) from private.christmas_ranked() r where r.user_id = auth.uid()),
    'players', (select count(*) from private.christmas_ranked())
  );
$$;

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
  elsif c.verify = 'game' then
    return (select coalesce(max(score), 0) from public.christmas_games
      where user_id = uid and finished_at is not null and not flagged);
  end if;
  return 0;
end;
$$;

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
    'items', coalesce((
      select json_agg(json_build_object(
        'key', c.key, 'title', c.title, 'description', c.description, 'stars', c.stars,
        'verify', c.verify, 'target', c.target, 'action', c.action,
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

  insert into public.christmas_challenge_claims (user_id, key, stars) values (uid, p_key, c.stars);
  update public.profiles set points = points + c.stars where id = uid returning points into new_points;
  insert into public.point_transactions (user_id, amount, kind, note) values (uid, c.stars, 'challenge', 'Wyzwanie: ' || c.title);

  return json_build_object('key', p_key, 'stars', c.stars, 'points', new_points);
end;
$$;

create or replace function public.christmas_finalize()
returns json language plpgsql security definer set search_path = '' as $$
declare
  s record;
  winner record;
  prize jsonb;
  prize_name text;
  new_code text;
  valid_until timestamptz := now() + interval '30 days';
  created integer := 0;
begin
  select * into s from public.christmas_settings where id = 1 for update;
  if not found or now() < s.ends_at then return json_build_object('finalized', false, 'created', 0); end if;
  if s.finalized_at is not null then return json_build_object('finalized', true, 'created', 0); end if;

  for winner in select r.user_id, r.score, r.rank as place from private.christmas_ranked() r where r.rank <= 10 order by r.rank loop
    select p into prize from jsonb_array_elements(s.prizes) p where (p->>'place')::int = winner.place;
    if winner.place <= 3 and prize is not null then
      prize_name := 'Święta ' || winner.place || '. miejsce: ' || (prize->>'title');
      loop
        new_code := 'MIKOLAJ-' || upper(substr(md5(gen_random_uuid()::text), 1, 4));
        exit when not exists (select 1 from public.reward_redemptions where code = new_code);
      end loop;
      insert into public.reward_redemptions (user_id, reward, cost, code, items, expires_at)
      values (winner.user_id, prize_name, 0, new_code, coalesce(prize->'items', '[]'::jsonb), valid_until);
      insert into public.christmas_winners (place, user_id, score, prize, stars, code, expires_at)
      values (winner.place, winner.user_id, winner.score, prize_name, 0, new_code, valid_until);
    elsif winner.place > 3 then
      if s.runner_up_stars > 0 then
        update public.profiles set points = points + s.runner_up_stars where id = winner.user_id;
        insert into public.point_transactions (user_id, amount, kind, note)
        values (winner.user_id, s.runner_up_stars, 'game', 'Świąteczny Burger: ' || winner.place || '. miejsce');
      end if;
      insert into public.christmas_winners (place, user_id, score, prize, stars)
      values (winner.place, winner.user_id, winner.score, 'Święta ' || winner.place || '. miejsce: ' || s.runner_up_stars || ' Stars', s.runner_up_stars);
    end if;
    created := created + 1;
  end loop;

  update public.christmas_settings set finalized_at = now() where id = 1;
  return json_build_object('finalized', true, 'created', created);
end;
$$;

revoke all on function private.christmas_ranked(), private.christmas_progress(uuid, public.christmas_challenges, public.christmas_settings) from public, anon, authenticated;
revoke all on function public.christmas_finalize() from public, anon, authenticated;
revoke all on function public.christmas_start_game(), public.christmas_finish_game(uuid, integer, integer), public.christmas_claim(text) from public, anon;
grant execute on function public.christmas_start_game(), public.christmas_finish_game(uuid, integer, integer), public.christmas_claim(text) to authenticated;
grant execute on function public.christmas_state(), public.christmas_leaderboard(), public.christmas_challenges_state() to anon, authenticated;
