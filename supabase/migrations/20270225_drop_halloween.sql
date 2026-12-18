-- Gra Halloween zakończona (nagrody przepadły 2 grudnia). Usuwa jej tabele i funkcje.
-- Uruchomić dopiero po wdrożeniu kodu bez zakładki Halloween.

drop function if exists public.halloween_finalize();
drop function if exists public.halloween_finish_game(uuid, integer);
drop function if exists public.halloween_leaderboard();
drop function if exists public.halloween_public();
drop function if exists public.halloween_results();
drop function if exists public.halloween_start_game();
drop function if exists public.halloween_state();
drop function if exists public.halloween_stats(timestamp with time zone);

drop table if exists public.halloween_winners;
drop table if exists public.halloween_games;
drop table if exists public.halloween_settings;
