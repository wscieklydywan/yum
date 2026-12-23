-- Uzupełnia brakujące opisy (i skład z receptur) w menu_products wyłącznie tam, gdzie pole description było puste.
-- Istniejące opisy pozostają nienaruszone.

BEGIN;

UPDATE public.menu_products AS m
SET
  description = v.description,
  ingredients = COALESCE(NULLIF(m.ingredients, ARRAY[]::text[]), v.ingredients, m.ingredients, ARRAY[]::text[])
FROM (
  VALUES
    ('chicko-junior-86ebc5',
      'Panierowana polędwiczka z kurczaka w mniejszej bułce, ser cheddar, sałata lodowa, ogórek konserwowy, majonez i sos burgerowy.',
      ARRAY['Bułka junior', 'Polędwiczka z kurczaka', 'Ser cheddar', 'Sałata lodowa', 'Ogórek konserwowy', 'Majonez', 'Sos burgerowy']),
    ('yummy-junior-2b8dd8',
      'Wołowina 100% w mniejszej bułce, ser cheddar, ogórek konserwowy i sos burgerowy.',
      ARRAY['Bułka junior', 'Wołowina 100%', 'Ser cheddar', 'Ogórek konserwowy', 'Sos burgerowy']),
    ('o-yummy-junior-8fdee0',
      'Wołowina 100% w mniejszej bułce, 2 chrupiące krążki cebulowe, ser cheddar, ogórek konserwowy i sos burgerowy.',
      ARRAY['Bułka junior', 'Wołowina 100%', 'Krążki cebulowe', 'Ser cheddar', 'Ogórek konserwowy', 'Sos burgerowy']),
    ('bacon-junior-4c246e',
      'Wołowina 100% w mniejszej bułce, chrupiący boczek, ser cheddar, ogórek konserwowy i sos burgerowy.',
      ARRAY['Bułka junior', 'Wołowina 100%', 'Boczek', 'Ser cheddar', 'Ogórek konserwowy', 'Sos burgerowy']),
    ('dublet-yummy-junior-b48373',
      'Dwa burgery Yummy Junior w zestawie. Wołowina 100% w mniejszej bułce, ogórek konserwowy i sos burgerowy.',
      ARRAY['2x Bułka junior', '2x Wołowina 100%', 'Ogórek konserwowy', 'Sos burgerowy']),

    ('56675ce6-46e8-11f1-9141-525400080621',
      'Porcja 300 g chrupiących frytek (cienkie lub kręcone) z roztopionym tartym serem i wybranym sosem.',
      ARRAY['Frytki 300 g', 'Ser tarty', 'Sos do wyboru']),
    ('7fb4c9e9-6bd0-11eb-bdef-525400080521',
      'Złociste, cienkie frytki smażone na chrupko z odrobiną soli (250 g).',
      ARRAY['Frytki cienkie 250 g']),
    ('97e12a4e-6bd0-11eb-bdef-525400080521',
      'Chrupiące frytki kręcone w delikatnie przyprawionej panierce (250 g).',
      ARRAY['Frytki kręcone 250 g']),
    ('aa6195d2-6bd0-11eb-bdef-525400080521',
      'Chrupiące krążki cebulowe w złocistej panierce (10 szt.) z wybranym sosem.',
      ARRAY['Krążki cebulowe 10 szt.', 'Sos do wyboru']),
    ('cc546aea-6bd0-11eb-bdef-525400080521',
      'Złociste paluszki z ciągnącej się mozzarelli (6 lub 9 szt.) z wybranym sosem.',
      ARRAY['Paluszki mozzarella', 'Sos do wyboru']),
    ('bataty-086f9a',
      'Słodkie frytki z batatów smażone na chrupko (250 g).',
      ARRAY['Frytki z batatów 250 g']),

    ('pychotka-lotus-d9e8e9',
      'Kremowy deser lodowy na bazie mlecznej mieszanki Yummy z nutą ciasteczek Lotus.',
      ARRAY['Mieszanka lodowa', 'Ciasteczka Lotus']),
    ('ciastko-cookie-czekolada-98b84d',
      'Amerykańskie ciastko wypiekane na miejscu z kawałkami mlecznej i deserowej czekolady.',
      NULL::text[]),

    ('58e5d51c-6bd1-11eb-bdef-525400080521', 'Klasyczna, łagodniejsza czarna kawa parzona z większą ilością wody.', NULL::text[]),
    ('67bb47d7-6bd1-11eb-bdef-525400080521', 'Mocne, aromatyczne espresso ze świeżo mielonych ziaren.', NULL::text[]),
    ('6d8a4911-6bd1-11eb-bdef-525400080521', 'Delikatna kawa mleczna na bazie espresso i aksamitnie spienionego mleka.', NULL::text[]),
    ('herbata-1e76be', 'Rozgrzewająca klasyczna herbata parzona na świeżo.', NULL::text[]),

    ('b4ef1ed8-60f3-11f1-8ad9-525400080621', 'Orzeźwiający, cytrynowo-limonkowy 7UP ze słodkim syropem poziomkowym.', NULL::text[]),
    ('f5647827-60f3-11f1-8ad9-525400080621', 'Musujący 7UP z egzotycznym, owocowym syropem marakuja.', NULL::text[]),
    ('23c288b7-60f4-11f1-8ad9-525400080621', 'Mocno orzeźwiający 7UP z nutą chłodnej mięty lodowej.', NULL::text[]),
    ('08bcd63c-6bd1-11eb-bdef-525400080521', 'Orzeźwiająca lemoniada cytrynowo-pomarańczowa podawana na zimno (500 ml).', NULL::text[]),
    ('lemoniada-lesna-borowka-2daec5', 'Chłodna, owocowa lemoniada o smaku leśnej borówki.', NULL::text[]),
    ('ecd9ece3-6bd0-11eb-bdef-525400080521', 'Klasyczny, schłodzony napój gazowany Pepsi.', NULL::text[]),
    ('fa1a093f-6bd0-11eb-bdef-525400080521', 'Schłodzony napój gazowany Pepsi bez cukru.', NULL::text[]),
    ('fd7305d6-6bd0-11eb-bdef-525400080521', 'Orzeźwiający, gazowany napój o smaku soczystej pomarańczy.', NULL::text[]),
    ('017e4659-6bd1-11eb-bdef-525400080521', 'Lekki, cytrynowo-limonkowy napój gazowany podawany na zimno.', NULL::text[]),
    ('46bbcf70-6bd1-11eb-bdef-525400080521', 'Mocno schłodzona woda mineralna gazowana (500 ml).', NULL::text[]),
    ('3c3e4500-6bd1-11eb-bdef-525400080521', 'Schłodzona woda mineralna niegazowana (500 ml).', NULL::text[]),
    ('piwo-butelkowe-fc75d0', 'Zimne piwo butelkowe prosto z lodówki (500 ml).', NULL::text[]),
    ('piwo-lane-5470c1', 'Świeżo nalane, schłodzone piwo z kija (500 ml).', NULL::text[]),

    ('49015a35-6132-11ed-8bca-525400080621', 'Gęsty, klasyczny ketchup pomidorowy do frytek i burgerów (50 g).', NULL::text[]),
    ('75805489-6132-11ed-8bca-525400080621', 'Dymny, słodko-wytrawny sos BBQ do burgerów i przekąsek (50 g).', NULL::text[]),
    ('6969ecd9-6132-11ed-8bca-525400080621', 'Kremowy autorski sos burgerowy Yummy z nutą przypraw i ogórka (50 g).', NULL::text[]),
    ('5e9500f1-6132-11ed-8bca-525400080621', 'Słodki sos z wyraźnym, pikantnym akcentem papryczek chilli (50 ml).', NULL::text[]),
    ('52dcb168-6132-11ed-8bca-525400080621', 'Łagodnie słodki sos łączący miód i aromatyczną musztardę (50 g).', NULL::text[]),
    ('4ef45cfe-6132-11ed-8bca-525400080621', 'Kremowy sos czosnkowy, idealny do frytek i krążków cebulowych (50 g).', NULL::text[]),
    ('6380727a-6132-11ed-8bca-525400080621', 'Gładki, wyrazisty sos serowy do frytek i przekąsek (50 g).', NULL::text[]),
    ('4bd143ca-6132-11ed-8bca-525400080621', 'Klasyczny, kremowy majonez stołowy (50 g).', NULL::text[]),
    ('6223059c-6132-11ed-8bca-525400080621', 'Owocowo-korzenny sos słodko-kwaśny do kurczaka i przekąsek (50 ml).', NULL::text[]),
    ('4e0c5a41-25ae-11ef-9141-525400080621', 'Delikatny, łagodny sos śmietanowy z nutą ziół (50 g).', NULL::text[]),
    ('5a6b42d1-25ae-11ef-9141-525400080621', 'Wyrazisty, ostry sos dla fanów pikantnych smaków (50 g).', NULL::text[])
) AS v(id, description, ingredients)
WHERE m.id = v.id
  AND COALESCE(trim(m.description), '') = '';

COMMIT;
