begin;

-- Marketing stats and the dashboard are cached until the data behind them changes, never on a timer.
-- Every write to a table they read bumps a sequence (statement-level nextval: no row locks, no contention).
-- marketing_version() adds analytics_version, which already covers orders, points, recipes, costs and promotions,
-- so one number tells the app whether anything shown in the marketing panel could have changed.

create sequence if not exists private.marketing_version_seq;

create or replace function private.bump_marketing_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform nextval('private.marketing_version_seq');
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'marketing_events', 'promo_code_uses', 'reward_redemptions', 'wheel_prizes', 'loyalty_rewards', 'promo_codes',
    'halloween_settings', 'advent_settings', 'home_slides_settings', 'points_recovery_requests',
    'christmas_google_reviews', 'christmas_share_reviews', 'public_push_subscriptions', 'profiles', 'restaurant_settings'
  ] loop
    execute format('drop trigger if exists zz_marketing_version on public.%I', t);
    execute format('create trigger zz_marketing_version after insert or update or delete or truncate on public.%I for each statement execute function private.bump_marketing_version()', t);
  end loop;
end $$;

-- last_seen_at is touched on every app start; the "active in 30 days" count moves with the daily cache key instead.
drop trigger if exists zz_marketing_version on public.app_installs;
create trigger zz_marketing_version after insert or delete or truncate or update of platform on public.app_installs
  for each statement execute function private.bump_marketing_version();

create or replace function public.marketing_version()
returns bigint language sql stable security definer set search_path = '' as $$
  select (select last_value from private.marketing_version_seq) + (select last_value from private.analytics_version_seq)
$$;

revoke all on function public.marketing_version() from public, anon, authenticated;
revoke all on function private.bump_marketing_version() from public, anon, authenticated;
grant execute on function public.marketing_version() to service_role;

commit;
