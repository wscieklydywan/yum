-- Consolidate 12 visible menu categories into 8 clean categories:
-- 1. BURGERY (now includes Juniory + Vege with green 'Vege' badge)
-- 2. KURCZAK
-- 3. HOT DOG & ZAPIEKANKI
-- 4. ZESTAWY & BOXY (now includes Party Box)
-- 5. FRYTKI & DODATKI
-- 6. SOSY
-- 7. SHAKE & DESERY (Milkshake + Desery)
-- 8. NAPOJE

-- Move Juniory into BURGERY after standard burgers
UPDATE menu_products SET category_id = 'burgery', sort = 30 WHERE id = 'chicko-junior-86ebc5';
UPDATE menu_products SET category_id = 'burgery', sort = 31 WHERE id = 'yummy-junior-2b8dd8';
UPDATE menu_products SET category_id = 'burgery', sort = 32 WHERE id = 'o-yummy-junior-8fdee0';
UPDATE menu_products SET category_id = 'burgery', sort = 33 WHERE id = 'bacon-junior-4c246e';

-- Move Vege into BURGERY with explicit 'Vege' badge
UPDATE menu_products SET category_id = 'burgery', badge = 'Vege', sort = 34 WHERE id = '1f81858a-6bd2-11eb-bdef-525400080521';
UPDATE menu_products SET category_id = 'burgery', badge = 'Vege', sort = 35 WHERE id = '24cbacdd-6bd2-11eb-bdef-525400080521';

-- Move PARTY BOX into ZESTAWY
UPDATE menu_products SET category_id = 'zestawy', sort = 28 WHERE id = 'party-box-8a4fdf';

-- Move Desery products into milkshake (renamed to SHAKE & DESERY), preserving order after shakes
UPDATE menu_products SET category_id = 'milkshake', sort = sort + 40 WHERE category_id = 'desery';

-- Rename labels and assign clean 1..8 ordering
UPDATE menu_categories SET label = 'BURGERY', sort = 1 WHERE id = 'burgery';
UPDATE menu_categories SET label = 'KURCZAK', sort = 2 WHERE id = 'kurczak';
UPDATE menu_categories SET label = 'HOT DOG & ZAPIEKANKI', sort = 3 WHERE id = 'hot-dog';
UPDATE menu_categories SET label = 'ZESTAWY & BOXY', sort = 4 WHERE id = 'zestawy';
UPDATE menu_categories SET label = 'FRYTKI & DODATKI', sort = 5 WHERE id = 'frytki-dodatki';
UPDATE menu_categories SET label = 'SOSY', sort = 6 WHERE id = 'sosy';
UPDATE menu_categories SET label = 'SHAKE & DESERY', sort = 7 WHERE id = 'milkshake';
UPDATE menu_categories SET label = 'NAPOJE', sort = 8 WHERE id = 'napoje';
UPDATE menu_categories SET sort = 9 WHERE id = 'business-box';

-- Remove now-empty legacy categories safely
DELETE FROM menu_categories
WHERE id IN ('juniory', 'vege', 'desery', 'party-box', 'wrapy', 'kawa')
  AND NOT EXISTS (SELECT 1 FROM menu_products WHERE category_id = menu_categories.id);
