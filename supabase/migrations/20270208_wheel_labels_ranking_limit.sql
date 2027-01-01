-- Wheel points prizes get readable names, and the Christmas game ranking can return up to TOP 30.

update public.wheel_prizes
set label = points || ' Stars',
    description = case
      when points >= 12 then 'Główna wygrana – od razu na koncie'
      when points >= 8 then 'Duża wygrana – od razu na koncie'
      else 'Bonus od razu na koncie'
    end,
    updated_at = now()
where reward_type = 'points' and label = 'Nagroda';

drop function if exists public.christmas_game_leaderboard(text);

create or replace function public.christmas_game_leaderboard(p_game text default 'stack', p_limit integer default 10)
returns json
language sql
stable security definer
set search_path to ''
as $$
  select json_build_object(
    'top', coalesce((select json_agg(json_build_object('rank', r.rank, 'name', r.name, 'score', r.score, 'me', r.user_id = auth.uid()) order by r.rank)
      from private.christmas_ranked_game(p_game) r where r.rank <= least(greatest(coalesce(p_limit, 10), 1), 30)), '[]'::json),
    'me', (select json_build_object('rank', r.rank, 'name', r.name, 'score', r.score) from private.christmas_ranked_game(p_game) r where r.user_id = auth.uid()),
    'players', (select count(*) from private.christmas_ranked_game(p_game))
  )
  where p_game in ('stack', 'gift');
$$;

revoke all on function public.christmas_game_leaderboard(text, integer) from public;
grant execute on function public.christmas_game_leaderboard(text, integer) to anon, authenticated;
