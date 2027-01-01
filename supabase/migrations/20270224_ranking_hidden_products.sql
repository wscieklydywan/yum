-- Products the owner hides from the product rankings in reports (packaging, sauces…).
-- Keys: menu product id, or 'name:<name>' for lines without a product id.
alter table public.restaurant_settings
  add column if not exists ranking_hidden_products text[] not null default '{}';
