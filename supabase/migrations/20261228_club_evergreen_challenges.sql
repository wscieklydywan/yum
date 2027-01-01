-- Przekształcenie świątecznych wyzwań w całoroczne wyzwania Yummy Club („Zbieraj punkty za wyzwania”)
-- oraz wygaszenie zadań sezonowych (adwent, minigry świąteczne, progi świątecznych zamówień).

update public.christmas_challenges
set active = false
where key in (
  'advent_7',
  'game_10',
  'game_25',
  'game_50',
  'gift_50',
  'gift_150',
  'gift_300',
  'order_1',
  'big_order',
  'order_3',
  'order_5'
);

update public.christmas_challenges
set
  title = 'Dodaj Yummy na ekran',
  description = 'Zainstaluj aplikację Yummy Club - kupony i zamawianie zawsze pod ręką.',
  active = true,
  sort = 20
where key = 'install';

update public.christmas_challenges
set
  title = 'Udostępnij na Facebooku',
  description = 'Udostępnij post publicznie i wklej link do niego. Po sprawdzeniu dopiszemy Stars.',
  active = true,
  sort = 30
where key = 'share';

update public.christmas_challenges
set
  title = 'Zostaw opinię w Google',
  description = 'Napisz szczerą opinię o Yummy na wizytówce Google i podaj swoje imię lub nick. Po sprawdzeniu dopiszemy Stars.',
  active = true,
  sort = 40
where key = 'review';

create or replace function private.christmas_progress(uid uuid, c christmas_challenges, s christmas_settings)
returns integer
language plpgsql
stable
security definer
set search_path = ''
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
      where o.customer_id = uid and o.status = 'handed_off')::int;
  elsif c.verify = 'big_order' then
    return (select count(*) from public.orders o
      where o.customer_id = uid and o.status = 'handed_off' and o.total >= c.threshold)::int;
  elsif c.verify in ('game', 'gift') then
    return (select coalesce(max(score), 0) from public.christmas_games
      where user_id = uid and game = case when c.verify = 'gift' then 'gift' else 'stack' end
        and finished_at is not null and not flagged);
  elsif c.verify = 'advent' then
    return (select count(*) from public.advent_claims where user_id = uid)::int;
  elsif c.verify = 'share' then
    return case when exists (select 1 from public.christmas_share_reviews where user_id = uid and status = 'approved') then 1 else 0 end;
  elsif c.verify = 'google' then
    return case when exists (select 1 from public.christmas_google_reviews where user_id = uid and status = 'approved') then 1 else 0 end;
  end if;
  return 0;
end;
$$;

create or replace function public.christmas_challenges_state()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s public.christmas_settings;
begin
  select * into s from public.christmas_settings where id = 1;
  return json_build_object(
    'active', true,
    'starts_at', s.starts_at,
    'ends_at', s.ends_at,
    'coupon_until', greatest(s.ends_at, now()) + make_interval(days => s.coupon_days),
    'items', coalesce((
      select json_agg(json_build_object(
        'key', c.key, 'title', c.title, 'description', c.description, 'stars', c.stars,
        'verify', c.verify, 'target', c.target, 'threshold', c.threshold, 'action', c.action, 'stage', c.stage,
        'reward_title', c.reward_title,
        'progress', case when uid is null then 0 else least(c.target, private.christmas_progress(uid, c, s)) end,
        'claimed', exists (select 1 from public.christmas_challenge_claims cc where cc.user_id = uid and cc.key = c.key),
        'review', case
          when uid is null then null
          when c.verify = 'share' then (select r.status from public.christmas_share_reviews r where r.user_id = uid)
          when c.verify = 'google' then (select r.status from public.christmas_google_reviews r where r.user_id = uid)
        end,
        'review_url', case
          when uid is null then null
          when c.verify = 'share' then (select r.post_url from public.christmas_share_reviews r where r.user_id = uid)
          when c.verify = 'google' then (select r.google_name from public.christmas_google_reviews r where r.user_id = uid)
        end
      ) order by c.sort)
      from public.christmas_challenges c where c.active
    ), '[]'::json)
  );
end;
$$;

create or replace function public.christmas_claim(p_key text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s public.christmas_settings;
  c public.christmas_challenges;
  new_points integer;
  new_code text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into s from public.christmas_settings where id = 1;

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
      new_code := 'YUMMY-' || upper(substr(md5(gen_random_uuid()::text), 1, 5));
      exit when not exists (select 1 from public.reward_redemptions where code = new_code);
    end loop;
    insert into public.reward_redemptions (user_id, reward, cost, code, items, expires_at)
    values (uid, 'Wyzwanie: ' || coalesce(c.reward_title, c.title), 0, new_code, c.reward_items,
      now() + make_interval(days => s.coupon_days));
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

create or replace function public.christmas_share_attach_url(p_url text)
returns text
language plpgsql
security definer
set search_path = ''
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

create or replace function public.christmas_google_review_submit(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  clean text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 60);
  current_status text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if length(clean) < 2 then raise exception 'name_missing' using errcode = 'P0001'; end if;

  select status into current_status from public.christmas_google_reviews where user_id = uid for update;
  if current_status = 'approved' then return 'approved'; end if;

  insert into public.christmas_google_reviews (user_id, google_name, status, submitted_at)
  values (uid, clean, 'pending', now())
  on conflict (user_id) do update set google_name = excluded.google_name, status = 'pending', submitted_at = now(), reviewed_at = null, reviewed_by = null;
  return 'pending';
end;
$$;
