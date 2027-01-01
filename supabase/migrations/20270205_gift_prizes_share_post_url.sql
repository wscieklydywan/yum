-- Łap Prezenty gets its own prizes, the Facebook share pays more and customers can paste their post link to speed up review.

alter table public.christmas_settings
  add column if not exists gift_prizes jsonb not null default '[]'::jsonb,
  add column if not exists gift_runner_up_stars integer not null default 100;

update public.christmas_settings
set gift_prizes = '[
  {"place":1,"short":"Zestaw + shake","title":"VICE Zestaw + Milkshake","items":[
    {"name":"VICE Zestaw","quantity":1,"product_id":"vice-zestaw-ce50db"},
    {"name":"Milkshake Kinder Bueno","choice":true,"quantity":1,"product_id":"f6933aef-cd99-11ee-8fee-525400080621"}]},
  {"place":2,"short":"Burger + frytki","title":"Burger SUPER SER Smash + frytki","items":[
    {"name":"SUPER SER Smash","quantity":1,"product_id":"a6fb0261-aea8-11f1-8d3d-525400080621"},
    {"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"}]},
  {"place":3,"short":"Milkshake","title":"Milkshake Kinder Bueno","items":[
    {"name":"Milkshake Kinder Bueno","choice":true,"quantity":1,"product_id":"f6933aef-cd99-11ee-8fee-525400080621"}]}
]'::jsonb
where id = 1 and gift_prizes = '[]'::jsonb;

alter table public.christmas_winners add column if not exists game text not null default 'stack';
alter table public.christmas_winners drop constraint if exists christmas_winners_game_check;
alter table public.christmas_winners add constraint christmas_winners_game_check check (game in ('stack','gift'));
alter table public.christmas_winners drop constraint if exists christmas_winners_pkey;
alter table public.christmas_winners add primary key (game, place);

create or replace function public.christmas_state()
returns json
language plpgsql
stable security definer
set search_path to ''
as $$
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
    'gift_runner_up_stars', s.gift_runner_up_stars,
    'gift_prizes', (select coalesce(json_agg(json_build_object('place', p->>'place', 'title', p->>'title', 'short', p->>'short') order by (p->>'place')::int), '[]'::json) from jsonb_array_elements(s.gift_prizes) p),
    'best_score', coalesce(my.score, 0),
    'rank', my.rank,
    'games', (select count(*) from public.christmas_games where user_id = uid and game = 'stack' and finished_at is not null),
    'gift_best', (select coalesce(max(score), 0) from public.christmas_games where user_id = uid and game = 'gift' and finished_at is not null and not flagged),
    'gift_games', (select count(*) from public.christmas_games where user_id = uid and game = 'gift' and finished_at is not null)
  );
end;
$$;

create or replace function public.christmas_finalize()
returns json
language plpgsql
security definer
set search_path to ''
as $$
declare
  s record;
  winner record;
  prize jsonb;
  prize_name text;
  new_code text;
  game_label text;
  prizes jsonb;
  runner_stars integer;
  valid_until timestamptz := now() + interval '30 days';
  created integer := 0;
  g text;
begin
  select * into s from public.christmas_settings where id = 1 for update;
  if not found or now() < s.ends_at then return json_build_object('finalized', false, 'created', 0); end if;
  if s.finalized_at is not null then return json_build_object('finalized', true, 'created', 0); end if;

  foreach g in array array['stack','gift'] loop
    game_label := case when g = 'gift' then 'Łap Prezenty' else 'Świąteczny Burger' end;
    prizes := case when g = 'gift' then s.gift_prizes else s.prizes end;
    runner_stars := case when g = 'gift' then s.gift_runner_up_stars else s.runner_up_stars end;

    for winner in select r.user_id, r.score, r.rank as place from private.christmas_ranked_game(g) r where r.rank <= 10 order by r.rank loop
      prize := null;
      select p into prize from jsonb_array_elements(prizes) p where (p->>'place')::int = winner.place;
      if winner.place <= 3 and prize is not null then
        prize_name := game_label || ' ' || winner.place || '. miejsce: ' || (prize->>'title');
        loop
          new_code := case when g = 'gift' then 'ELF-' else 'MIKOLAJ-' end || upper(substr(md5(gen_random_uuid()::text), 1, 4));
          exit when not exists (select 1 from public.reward_redemptions where code = new_code);
        end loop;
        insert into public.reward_redemptions (user_id, reward, cost, code, items, expires_at)
        values (winner.user_id, prize_name, 0, new_code, coalesce(prize->'items', '[]'::jsonb), valid_until);
        insert into public.christmas_winners (game, place, user_id, score, prize, stars, code, expires_at)
        values (g, winner.place, winner.user_id, winner.score, prize_name, 0, new_code, valid_until);
      elsif winner.place > 3 then
        if runner_stars > 0 then
          update public.profiles set points = points + runner_stars where id = winner.user_id;
          insert into public.point_transactions (user_id, amount, kind, note)
          values (winner.user_id, runner_stars, 'game', game_label || ': ' || winner.place || '. miejsce');
        end if;
        insert into public.christmas_winners (game, place, user_id, score, prize, stars)
        values (g, winner.place, winner.user_id, winner.score, game_label || ' ' || winner.place || '. miejsce: ' || runner_stars || ' Stars', runner_stars);
      end if;
      created := created + 1;
    end loop;
  end loop;

  update public.christmas_settings set finalized_at = now() where id = 1;
  return json_build_object('finalized', true, 'created', created);
end;
$$;

-- Facebook share
alter table public.christmas_share_reviews add column if not exists post_url text;

update public.christmas_challenges
set stars = 150,
    title = 'Udostępnij na Facebooku',
    description = 'Udostępnij Yummy Rybnik na swoim Facebooku.'
where key = 'share';

create or replace function public.christmas_share_attach_url(p_url text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  clean text := btrim(coalesce(p_url, ''));
  current_status text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if length(clean) > 500 or clean !~* '^https://([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.watch)/\S+$' then
    raise exception 'invalid_url' using errcode = 'P0001';
  end if;

  select status into current_status from public.christmas_share_reviews where user_id = uid for update;
  if current_status = 'approved' then return 'approved'; end if;
  if current_status is null then
    insert into public.christmas_share_reviews (user_id, status, submitted_at, post_url) values (uid, 'pending', now(), clean);
  else
    update public.christmas_share_reviews
    set post_url = clean, status = 'pending',
        submitted_at = case when current_status = 'rejected' then now() else submitted_at end,
        reviewed_at = null, reviewed_by = null
    where user_id = uid;
  end if;
  return 'pending';
end;
$$;

revoke all on function public.christmas_share_attach_url(text) from public, anon;
grant execute on function public.christmas_share_attach_url(text) to authenticated;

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
          then (select r.status from public.christmas_share_reviews r where r.user_id = uid) end,
        'review_url', case when c.verify = 'share' and uid is not null
          then (select r.post_url from public.christmas_share_reviews r where r.user_id = uid) end
      ) order by c.sort)
      from public.christmas_challenges c where c.active
    ), '[]'::json)
  );
end;
$$;

grant execute on function public.christmas_challenges_state() to anon, authenticated;

create or replace function public.christmas_share_review_list()
returns json
language sql
stable security definer
set search_path to ''
as $$
  select coalesce(json_agg(row_to_json(r) order by r.status <> 'pending', r.post_url is null, r.submitted_at desc), '[]'::json)
  from (
    select rv.user_id, rv.status, rv.submitted_at, rv.reviewed_at, rv.post_url,
      p.full_name, p.email,
      l.code,
      (select count(*) from public.christmas_share_visits v where v.code = l.code)::int as visits,
      (select count(*) from public.christmas_share_visits v where v.code = l.code and v.created_at >= rv.submitted_at)::int as visits_since
    from public.christmas_share_reviews rv
    join public.profiles p on p.id = rv.user_id
    left join public.christmas_share_links l on l.user_id = rv.user_id
    where rv.status = 'pending' or rv.reviewed_at > now() - interval '14 days'
    limit 300
  ) r;
$$;

revoke all on function public.christmas_share_review_list() from public, anon, authenticated;
grant execute on function public.christmas_share_review_list() to service_role;
