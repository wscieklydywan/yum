-- Expose prize contents (item names, quantities, choice flag) so the ranking can show what each prize includes.
create or replace function public.christmas_state()
returns json
language plpgsql
stable security definer
set search_path to ''
as $function$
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
    'gift_games', (select count(*) from public.christmas_games where user_id = uid and game = 'gift' and finished_at is not null)
  );
end;
$function$;
