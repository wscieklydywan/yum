-- Kampania świąteczna: rozliczenie kosztów i przychodów, opinia Google sprawdzana ręcznie,
-- śledzenie użytych kuponów i nowe nagrody za Stars.

-- 1. Użyte kupony. Kasa usuwa kupon przy realizacji, więc zapisujemy to, zanim zniknie.
create table if not exists public.coupon_uses (
  code text primary key,
  user_id uuid,
  reward text not null,
  items jsonb not null default '[]'::jsonb,
  discount_type text,
  discount_value numeric,
  issued_at timestamptz,
  used_at timestamptz not null default now()
);
alter table public.coupon_uses enable row level security;
revoke all on public.coupon_uses from anon, authenticated;

create or replace function private.track_coupon_use()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if old.expires_at > now() then
    insert into public.coupon_uses (code, user_id, reward, items, discount_type, discount_value, issued_at)
    values (old.code, old.user_id, old.reward, coalesce(old.items, '[]'::jsonb), old.discount_type, old.discount_value, old.created_at)
    on conflict (code) do update set used_at = now();
  end if;
  return old;
end;
$$;

-- Kasa przywraca kupon, gdy zamówienie się nie zapisze – wtedy to nie było użycie.
create or replace function private.untrack_coupon_use()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  delete from public.coupon_uses where code = new.code;
  return new;
end;
$$;

drop trigger if exists track_coupon_use on public.reward_redemptions;
create trigger track_coupon_use after delete on public.reward_redemptions
  for each row execute function private.track_coupon_use();
drop trigger if exists untrack_coupon_use on public.reward_redemptions;
create trigger untrack_coupon_use after insert on public.reward_redemptions
  for each row execute function private.untrack_coupon_use();

-- 2. Opinia w Google: klient podaje imię z opinii, obsługa sprawdza wizytówkę i akceptuje.
create table if not exists public.christmas_google_reviews (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  google_name text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
alter table public.christmas_google_reviews enable row level security;
revoke all on public.christmas_google_reviews from anon, authenticated;

alter table public.christmas_challenges drop constraint if exists christmas_challenges_verify_check;
alter table public.christmas_challenges add constraint christmas_challenges_verify_check
  check (verify = any (array['push','email','install','orders','game','gift','honor','advent','big_order','share','google']));

update public.christmas_challenges
set verify = 'google',
    active = true,
    title = 'Zostaw opinię w Google',
    description = 'Napisz szczerą opinię o Yummy na naszej wizytówce Google i podaj imię, pod którym ją dodałeś. Po sprawdzeniu dopiszemy Stars.',
    stage = 'start'
where key = 'review';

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
  elsif c.verify = 'google' then
    return case when exists (select 1 from public.christmas_google_reviews where user_id = uid and status = 'approved') then 1 else 0 end;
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

create or replace function public.christmas_google_review_submit(p_name text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  s public.christmas_settings;
  clean text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 60);
  current_status text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into s from public.christmas_settings where id = 1;
  if now() < s.starts_at or now() >= s.ends_at then raise exception 'campaign_inactive' using errcode = 'P0001'; end if;
  if length(clean) < 2 then raise exception 'name_missing' using errcode = 'P0001'; end if;

  select status into current_status from public.christmas_google_reviews where user_id = uid for update;
  if current_status = 'approved' then return 'approved'; end if;

  insert into public.christmas_google_reviews (user_id, google_name, status, submitted_at)
  values (uid, clean, 'pending', now())
  on conflict (user_id) do update set google_name = excluded.google_name, status = 'pending', submitted_at = now(), reviewed_at = null, reviewed_by = null;
  return 'pending';
end;
$$;

create or replace function public.christmas_google_review_list()
returns json
language sql
stable security definer
set search_path to ''
as $$
  select coalesce(json_agg(row_to_json(r) order by r.status <> 'pending', r.submitted_at desc), '[]'::json)
  from (
    select rv.user_id, rv.status, rv.submitted_at, rv.reviewed_at, rv.google_name, p.full_name, p.email
    from public.christmas_google_reviews rv
    join public.profiles p on p.id = rv.user_id
    where rv.status = 'pending' or rv.reviewed_at > now() - interval '14 days'
    limit 300
  ) r;
$$;

create or replace function public.christmas_google_review_decide(p_user uuid, p_approve boolean, p_reviewer uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  c public.christmas_challenges;
  current_status text;
begin
  select status into current_status from public.christmas_google_reviews where user_id = p_user for update;
  if current_status is null then raise exception 'review_missing' using errcode = 'P0002'; end if;
  if current_status = 'approved' then return 'approved'; end if;

  if not p_approve then
    update public.christmas_google_reviews set status = 'rejected', reviewed_at = now(), reviewed_by = p_reviewer where user_id = p_user;
    return 'rejected';
  end if;

  update public.christmas_google_reviews set status = 'approved', reviewed_at = now(), reviewed_by = p_reviewer where user_id = p_user;

  select * into c from public.christmas_challenges where key = 'review';
  if found and not exists (select 1 from public.christmas_challenge_claims where user_id = p_user and key = 'review') then
    insert into public.christmas_challenge_claims (user_id, key, stars, code) values (p_user, 'review', c.stars, null);
    if c.stars > 0 then
      update public.profiles set points = points + c.stars where id = p_user;
      insert into public.point_transactions (user_id, amount, kind, note) values (p_user, c.stars, 'challenge', 'Wyzwanie: ' || c.title);
    end if;
  end if;
  return 'approved';
end;
$$;

revoke all on function public.christmas_google_review_submit(text) from public, anon;
grant execute on function public.christmas_google_review_submit(text) to authenticated;
revoke all on function public.christmas_google_review_list() from public, anon, authenticated;
revoke all on function public.christmas_google_review_decide(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.christmas_google_review_list() to service_role;
grant execute on function public.christmas_google_review_decide(uuid, boolean, uuid) to service_role;

-- 3. Rozliczenie kampanii w jednym miejscu.
create or replace function public.christmas_economics()
returns json
language plpgsql
stable security definer
set search_path to ''
as $$
declare
  s public.christmas_settings;
  star_value numeric;
  fc numeric;
  period_end timestamptz;
  span interval;
  result json;
begin
  select * into s from public.christmas_settings where id = 1;
  select coalesce(points_payment_value, 0.08), coalesce(food_cost_percent, 30) / 100.0
    into star_value, fc from public.restaurant_settings where id = 1;
  period_end := least(now(), s.ends_at);
  span := greatest(period_end - s.starts_at, interval '0');

  with granted as (
    select t.user_id,
      sum(t.amount) filter (where t.kind = 'advent') as advent,
      sum(t.amount) filter (where t.kind = 'challenge') as challenge,
      sum(t.amount) filter (where t.kind = 'game') as game,
      sum(t.amount) as total
    from public.point_transactions t
    where t.amount > 0 and t.created_at >= s.starts_at
      and (t.kind in ('advent', 'challenge')
        or (t.kind = 'game' and t.note ~ '^(Łap Prezenty|Świąteczny Burger)'))
    group by t.user_id
  ),
  spent as (
    select t.user_id,
      -sum(t.amount) filter (where t.kind = 'payment') as payment,
      -sum(t.amount) filter (where t.kind in ('redeem', 'spin_cost')) as other,
      -sum(t.amount) as total
    from public.point_transactions t
    where t.amount < 0 and t.kind in ('payment', 'redeem', 'spin_cost') and t.created_at >= s.starts_at
    group by t.user_id
  ),
  per_user as (
    select g.user_id, g.total as granted,
      least(g.total, coalesce(sp.total, 0)) as used,
      case when coalesce(sp.total, 0) > 0
        then least(g.total, sp.total) * coalesce(sp.payment, 0)::numeric / sp.total else 0 end as used_payment,
      least(greatest(g.total - least(g.total, coalesce(sp.total, 0)), 0), greatest(p.points, 0)) as outstanding
    from granted g
    left join spent sp on sp.user_id = g.user_id
    join public.profiles p on p.id = g.user_id
  ),
  codes as (
    select code, 'advent'::text as source from public.advent_claims where code is not null
    union all select code, 'challenge' from public.christmas_challenge_claims where code is not null
    union all select code, 'game' from public.christmas_winners where code is not null
  ),
  coupon_value as (
    select u.code, c.source,
      coalesce((
        select sum(coalesce((i->>'quantity')::int, 1) * coalesce(m1.price, m2.price, 0))
        from jsonb_array_elements(u.items) i
        left join public.menu_products m1 on m1.id = i->>'product_id'
        left join lateral (select price from public.menu_products where upper(name) = upper(i->>'name') limit 1) m2 on m1.id is null
      ), 0) as menu_value,
      u.discount_type
    from public.coupon_uses u join codes c on c.code = u.code
  ),
  participants as (
    select user_id from public.advent_claims
    union select user_id from public.christmas_challenge_claims
    union select user_id from public.christmas_games where finished_at >= s.starts_at
  ),
  during as (
    select o.customer_id, count(*) as n, sum(o.total) as revenue
    from public.orders o join participants p on p.user_id = o.customer_id
    where o.status = 'handed_off' and o.created_at >= s.starts_at and o.created_at < period_end
    group by o.customer_id
  ),
  before as (
    select o.customer_id, count(*) as n, sum(o.total) as revenue
    from public.orders o join participants p on p.user_id = o.customer_id
    where o.status = 'handed_off' and o.created_at >= s.starts_at - span and o.created_at < s.starts_at
    group by o.customer_id
  ),
  first_orders as (
    select o.customer_id, min(o.created_at) as first_at
    from public.orders o join participants p on p.user_id = o.customer_id
    where o.status = 'handed_off'
    group by o.customer_id
  ),
  link_orders as (
    select o.id, o.total, o.customer_id, o.utm_content,
      (o.customer_id is null or o.customer_id not in (select user_id from participants)) as outsider
    from public.orders o
    where o.status = 'handed_off' and o.utm_campaign = 'swieta' and o.created_at >= s.starts_at
  )
  select json_build_object(
    'starts_at', s.starts_at,
    'ends_at', s.ends_at,
    'period_end', period_end,
    'star_value', star_value,
    'food_cost_percent', fc * 100,
    'stars', json_build_object(
      'advent', (select coalesce(sum(advent), 0) from granted),
      'challenge', (select coalesce(sum(challenge), 0) from granted),
      'game', (select coalesce(sum(game), 0) from granted),
      'granted', (select coalesce(sum(granted), 0) from per_user),
      'used', (select coalesce(round(sum(used)), 0) from per_user),
      'used_payment', (select coalesce(round(sum(used_payment)), 0) from per_user),
      'used_other', (select coalesce(round(sum(used - used_payment)), 0) from per_user),
      'outstanding', (select coalesce(round(sum(outstanding)), 0) from per_user),
      'holders', (select count(*) from per_user)
    ),
    'coupons', json_build_object(
      'issued', (select count(*) from codes),
      'used', (select count(*) from coupon_value),
      'waiting', (select count(*) from codes c join public.reward_redemptions r on r.code = c.code where r.expires_at > now()),
      'used_menu_value', (select coalesce(round(sum(menu_value), 2), 0) from coupon_value),
      'discount_used', (select count(*) from coupon_value where discount_type is not null),
      'by_source', coalesce((select json_object_agg(source, n) from (select source, count(*) n from coupon_value group by source) x), '{}'::json)
    ),
    'participants', json_build_object(
      'people', (select count(*) from participants),
      'orders', (select coalesce(sum(n), 0) from during),
      'revenue', (select coalesce(round(sum(revenue), 2), 0) from during),
      'before_orders', (select coalesce(sum(n), 0) from before),
      'before_revenue', (select coalesce(round(sum(revenue), 2), 0) from before),
      'new_customers', (select count(*) from first_orders where first_at >= s.starts_at and first_at < period_end)
    ),
    'links', json_build_object(
      'links', (select count(*) from public.christmas_share_links),
      'visits', (select count(*) from public.christmas_share_visits),
      'orders', (select count(*) from link_orders),
      'revenue', (select coalesce(round(sum(total), 2), 0) from link_orders),
      'outsider_orders', (select count(*) from link_orders where outsider),
      'outsider_revenue', (select coalesce(round(sum(total) filter (where outsider), 2), 0) from link_orders)
    )
  ) into result;
  return result;
end;
$$;

revoke all on function public.christmas_economics() from public, anon, authenticated;
grant execute on function public.christmas_economics() to service_role;

-- 4. Nowe nagrody za Stars: zestawy spoza menu. Cena w Stars ~10% taniej niż wartość w menu,
-- a koszt dla lokalu to tylko koszt jedzenia (~30%), czyli ok. 0,027 zł za 1 Star.
insert into public.loyalty_rewards (key, name, note, cost, menu_value, items, image, active, sort) values
  ('sauce_trio', 'Trio sosów', 'Burgerowy, czosnkowy i serowy', 68, 6,
    '[{"name":"BURGEROWY","quantity":1,"product_id":"6969ecd9-6132-11ed-8bca-525400080621"},{"name":"CZOSNKOWY","quantity":1,"product_id":"4ef45cfe-6132-11ed-8bca-525400080621"},{"name":"SEROWY","quantity":1,"product_id":"6380727a-6132-11ed-8bca-525400080621"}]'::jsonb,
    '/images/ingredient-sauce.webp', true, 15),
  ('bataty_cheese', 'Bataty z sosem serowym', 'Słodkie ziemniaki + sos serowy', 225, 19.99,
    '[{"name":"Bataty","quantity":1,"product_id":"bataty-086f9a"},{"name":"SEROWY","quantity":1,"product_id":"6380727a-6132-11ed-8bca-525400080621"}]'::jsonb,
    '/images/fries.webp', true, 45),
  ('junior_box', 'Junior Box', 'Bacon Junior + frytki cienkie', 345, 30.98,
    '[{"name":"Bacon Junior","quantity":1,"product_id":"bacon-junior-4c246e"},{"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"}]'::jsonb,
    '/images/club-home-burger.webp', true, 65),
  ('sweet_duo', 'Słodki duet', 'Milkshake + churros 4 szt.', 349, 30.98,
    '[{"name":"MILKSHAKE","quantity":1,"product_id":"157480be-e788-11ed-9f7b-525400080621"},{"name":"Churros łezka 4szt","quantity":1,"product_id":"1b0832a7-b433-11f1-8d3d-525400080621"}]'::jsonb,
    '/images/about-shake-real.webp', true, 68),
  ('snack_party', 'Przekąskowa uczta', 'Krążki + serki mozzarella + nuggetsy + 2 sosy', 569, 50.97,
    '[{"name":"KRĄŻKI CEBULOWE","quantity":1,"product_id":"aa6195d2-6bd0-11eb-bdef-525400080521"},{"name":"SERKI MOZZARELLA","quantity":1,"product_id":"cc546aea-6bd0-11eb-bdef-525400080521"},{"name":"NUGGETSY","quantity":1,"product_id":"70297c89-6bd0-11eb-bdef-525400080521"},{"name":"BURGEROWY","quantity":1,"product_id":"6969ecd9-6132-11ed-8bca-525400080621"},{"name":"CZOSNKOWY","quantity":1,"product_id":"4ef45cfe-6132-11ed-8bca-525400080621"}]'::jsonb,
    '/images/onion-rings.webp', true, 75),
  ('smash_combo', 'Zestaw SUPER SER Smash', 'Najpopularniejszy burger + frytki + napój', 615, 54.48,
    '[{"name":"SUPER SER Smash","quantity":1,"product_id":"a6fb0261-aea8-11f1-8d3d-525400080621"},{"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"},{"name":"PEPSI","choice":true,"quantity":1,"product_id":"ecd9ece3-6bd0-11eb-bdef-525400080521"}]'::jsonb,
    '/images/combo.webp', true, 85)
on conflict (key) do nothing;
