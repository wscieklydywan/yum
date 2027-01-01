-- Anonymous visitors only read the public menu, restaurant settings, promotions,
-- and loyalty/wheel rewards (the only tables with RLS policies for anon).
-- Everything else is served by the server with the secret key or by
-- SECURITY DEFINER functions, so the Supabase default table grants are removed
-- as defense in depth in case RLS is ever disabled on a table.

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

grant select on
  public.menu_categories,
  public.menu_products,
  public.menu_product_variants,
  public.menu_modifier_groups,
  public.menu_modifier_options,
  public.menu_product_modifier_groups,
  public.restaurant_settings,
  public.promotions,
  public.loyalty_rewards,
  public.wheel_prizes
to anon;

-- New tables no longer grant anon access automatically.
-- A future public-read table needs an explicit "grant select ... to anon".
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
