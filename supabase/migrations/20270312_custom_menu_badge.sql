ALTER TABLE public.menu_products DROP CONSTRAINT IF EXISTS menu_products_badge_check;
ALTER TABLE public.menu_products ADD CONSTRAINT menu_products_badge_check
  CHECK (badge IS NULL OR (char_length(btrim(badge)) >= 1 AND char_length(badge) <= 24));
