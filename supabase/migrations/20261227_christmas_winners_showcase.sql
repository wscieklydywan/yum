-- Ogłoszenie zwycięzców świątecznych gier: okno ekspozycji po zakończeniu oraz publiczne podium i wygrane zalogowanego gracza.

alter table public.christmas_settings
  add column if not exists showcase_until timestamptz not null default timestamptz '2027-01-11 23:59:59 Europe/Warsaw';

alter table public.christmas_winners
  add column if not exists emailed_at timestamptz;

create or replace function public.christmas_state()
returns json
language plpgsql
stable
security definer
set search_path = ''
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
    'showcase', now() >= s.ends_at and s.finalized_at is not null and now() < s.showcase_until,
    'showcase_until', s.showcase_until,
    'starts_at', s.starts_at,
    'ends_at', s.ends_at,
    'runner_up_stars', s.runner_up_stars,
    'prizes', (
      select coalesce(json_agg(json_build_object(
        'place', p->>'place', 'title', p->>'title', 'short', p->>'short',
        'items', (select coalesce(json_agg(json_build_object('name', i->>'name', 'quantity', coalesce((i->>'quantity')::int, 1), 'choice', coalesce((i->>'choice')::boolean, false))), '[]'::json) from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) i)
      ) order by (p->>'place')::int), '[]'::json)
      from jsonb_array_elements(s.prizes) p
    ),
    'gift_runner_up_stars', s.gift_runner_up_stars,
    'gift_prizes', (
      select coalesce(json_agg(json_build_object(
        'place', p->>'place', 'title', p->>'title', 'short', p->>'short',
        'items', (select coalesce(json_agg(json_build_object('name', i->>'name', 'quantity', coalesce((i->>'quantity')::int, 1), 'choice', coalesce((i->>'choice')::boolean, false))), '[]'::json) from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) i)
      ) order by (p->>'place')::int), '[]'::json)
      from jsonb_array_elements(s.gift_prizes) p
    ),
    'best_score', coalesce(my.score, 0),
    'rank', my.rank,
    'games', (select count(*) from public.christmas_games where user_id = uid and game = 'stack' and finished_at is not null),
    'gift_best', (select coalesce(max(score), 0) from public.christmas_games where user_id = uid and game = 'gift' and finished_at is not null and not flagged),
    'gift_games', (select count(*) from public.christmas_games where user_id = uid and game = 'gift' and finished_at is not null),
    'winners', json_build_object(
      'stack', coalesce((
        select json_agg(json_build_object(
          'place', w.place,
          'name', private.halloween_display_name(pr.full_name),
          'score', w.score,
          'prize', coalesce((select p->>'title' from jsonb_array_elements(s.prizes) p where (p->>'place')::int = w.place), w.prize),
          'short', coalesce((select p->>'short' from jsonb_array_elements(s.prizes) p where (p->>'place')::int = w.place), w.prize),
          'me', w.user_id = uid
        ) order by w.place)
        from public.christmas_winners w
        join public.profiles pr on pr.id = w.user_id
        where w.game = 'stack' and w.place <= 3
      ), '[]'::json),
      'gift', coalesce((
        select json_agg(json_build_object(
          'place', w.place,
          'name', private.halloween_display_name(pr.full_name),
          'score', w.score,
          'prize', coalesce((select p->>'title' from jsonb_array_elements(s.gift_prizes) p where (p->>'place')::int = w.place), w.prize),
          'short', coalesce((select p->>'short' from jsonb_array_elements(s.gift_prizes) p where (p->>'place')::int = w.place), w.prize),
          'me', w.user_id = uid
        ) order by w.place)
        from public.christmas_winners w
        join public.profiles pr on pr.id = w.user_id
        where w.game = 'gift' and w.place <= 3
      ), '[]'::json)
    ),
    'my_wins', case when uid is null then '[]'::json else coalesce((
      select json_agg(json_build_object(
        'game', w.game,
        'place', w.place,
        'score', w.score,
        'prize', w.prize,
        'stars', w.stars,
        'code', w.code,
        'expires_at', w.expires_at
      ) order by w.game desc, w.place asc)
      from public.christmas_winners w
      where w.user_id = uid
    ), '[]'::json) end
  );
end;
$$;

revoke all on function public.christmas_state() from public;
grant execute on function public.christmas_state() to anon, authenticated, service_role;
