-- Kody z kalendarza adwentowego są ważne tyle dni, ile ustawiono w kampanii (domyślnie 7).
create or replace function public.advent_open(p_day integer)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s record;
  d record;
  today integer;
  new_code text;
  new_points integer;
  reward_name text;
  valid_until timestamptz;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into s from public.advent_settings where id = 1;
  if not found or s.mode <> 'live' then
    raise exception 'advent_inactive' using errcode = 'P0001';
  end if;

  today := private.advent_today(s.starts_on);
  if p_day is null or p_day < 1 or p_day > s.days or p_day > today or today > s.days then
    raise exception 'window_locked' using errcode = 'P0001';
  end if;
  if p_day < today and not s.allow_late then
    raise exception 'window_missed' using errcode = 'P0001';
  end if;

  perform 1 from public.profiles where id = uid and role = 'klient' for update;
  if not found then
    raise exception 'profile_missing' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.advent_claims where user_id = uid and day = p_day) then
    raise exception 'already_opened' using errcode = 'P0001';
  end if;

  select * into d from public.advent_days where day = p_day;
  if not found then
    raise exception 'window_locked' using errcode = 'P0001';
  end if;

  reward_name := coalesce(nullif(trim(d.title), ''), 'Niespodzianka');

  if d.kind = 'stars' and d.stars > 0 then
    update public.profiles set points = points + d.stars where id = uid returning points into new_points;
    insert into public.point_transactions (user_id, amount, kind, note)
    values (uid, d.stars, 'advent', 'Kalendarz adwentowy · ' || p_day || ' grudnia');
  elsif d.kind in ('food', 'discount') then
    loop
      new_code := 'ADW-' || upper(substr(md5(gen_random_uuid()::text), 1, 5));
      exit when not exists (select 1 from public.reward_redemptions where code = new_code);
    end loop;
    valid_until := now() + make_interval(days => greatest(coalesce(s.coupon_valid_days, 7), 1));
    insert into public.reward_redemptions (user_id, reward, cost, code, items, expires_at, discount_type, discount_value)
    values (
      uid,
      'Kalendarz adwentowy: ' || reward_name,
      0,
      new_code,
      case when d.kind = 'food' then d.items else '[]'::jsonb end,
      valid_until,
      case when d.kind = 'discount' then d.discount_type end,
      case when d.kind = 'discount' then d.discount_value end
    );
  end if;

  insert into public.advent_claims (user_id, day, kind, title, stars, code)
  values (uid, p_day, d.kind, reward_name, case when d.kind = 'stars' then d.stars else 0 end, new_code);

  if new_points is null then
    select points into new_points from public.profiles where id = uid;
  end if;

  return json_build_object(
    'day', p_day,
    'kind', d.kind,
    'title', reward_name,
    'description', d.description,
    'stars', case when d.kind = 'stars' then d.stars else 0 end,
    'code', new_code,
    'expires_at', valid_until,
    'points', new_points
  );
end;
$$;
