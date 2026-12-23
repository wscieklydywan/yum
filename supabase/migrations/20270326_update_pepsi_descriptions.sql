-- Remove "o smaku coli" phrasing from Pepsi and Pepsi Max while keeping uniform description length.
UPDATE menu_products
SET description = 'Klasyczne, mocno gazowane Pepsi z lodówki, idealnie orzeźwiające do posiłku.'
WHERE category_id = 'napoje' AND lower(name) = 'pepsi';

UPDATE menu_products
SET description = 'Orzeźwiające, mocno gazowane Pepsi w wersji zero cukru podawane na zimno.'
WHERE category_id = 'napoje' AND lower(name) = 'pepsi max';
