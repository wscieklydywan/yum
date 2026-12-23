-- Separate tab for Junior burgers ("JUNIORY") right after "BURGERY".
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM menu_categories WHERE id = 'juniory') THEN
    UPDATE menu_categories
    SET sort = sort + 1
    WHERE sort >= 2;

    INSERT INTO menu_categories (id, label, image, sort)
    VALUES (
      'juniory',
      'JUNIORY',
      'https://gjgalsvzfrywlkkqogjn.supabase.co/storage/v1/object/public/menu-images/categories/490362af-b28f-4251-8d2b-256a1b1349b1.webp',
      2
    );
  END IF;
END $$;

UPDATE menu_products SET category_id = 'juniory', sort = 1 WHERE id = 'chicko-junior-86ebc5';
UPDATE menu_products SET category_id = 'juniory', sort = 2 WHERE id = 'yummy-junior-2b8dd8';
UPDATE menu_products SET category_id = 'juniory', sort = 3 WHERE id = 'o-yummy-junior-8fdee0';
UPDATE menu_products SET category_id = 'juniory', sort = 4 WHERE id = 'bacon-junior-4c246e';
