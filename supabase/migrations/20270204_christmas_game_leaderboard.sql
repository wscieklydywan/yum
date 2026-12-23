-- Ranking per gra (stack = Świąteczny Burger, gift = Łap Prezenty).
create or replace function private.christmas_ranked_game(p_game text)
returns table (user_id uuid, score integer, rank bigint, name text)
language sql stable security definer set search_path = '' as $$
  with best as (
    select distinct on (g.user_id) g.user_id, g.score, g.finished_at
    from public.christmas_games g
    where g.game = p_game and g.finished_at is not null and not g.flagged and g.score > 0
    order by g.user_id, g.score desc, g.finished_at asc
  )
  select b.user_id, b.score, row_number() over (order by b.score desc, b.finished_at asc), private.halloween_display_name(p.full_name)
  from best b join public.profiles p on p.id = b.user_id;
$$;

create or replace function public.christmas_game_leaderboard(p_game text default 'stack')
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'top', coalesce((select json_agg(json_build_object('rank', r.rank, 'name', r.name, 'score', r.score, 'me', r.user_id = auth.uid()) order by r.rank)
      from private.christmas_ranked_game(p_game) r where r.rank <= 10), '[]'::json),
    'me', (select json_build_object('rank', r.rank, 'name', r.name, 'score', r.score) from private.christmas_ranked_game(p_game) r where r.user_id = auth.uid()),
    'players', (select count(*) from private.christmas_ranked_game(p_game))
  )
  where p_game in ('stack', 'gift');
$$;

revoke all on function private.christmas_ranked_game(text) from public, anon, authenticated;
grant execute on function public.christmas_game_leaderboard(text) to anon, authenticated;
