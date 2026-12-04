-- Zestawy za Stars (poza menu) + usunięcie pozycji VICE (dostępne tylko do 30.11) z kampanii świątecznej.
-- Wycena: klient zbiera 1 Star za 1 zł. Pojedyncze nagrody kosztują 12,5 Stars za 1 zł wartości (tyle co płatność Stars, 1 Star = 0,08 zł).
-- Zestawy są tańsze: ok. 11–11,25 Stars za 1 zł, a największy ok. 10,7 – im większy zestaw, tym bardziej się opłaca zbierać.
-- Opcja "choice" pozwala wybrać inny produkt z tej samej kategorii do tej samej ceny (np. CHICKO zamiast SERTASTIC).

insert into public.loyalty_rewards (key, name, note, cost, menu_value, image, items, active, sort) values
  ('junior_box', 'Junior Box', 'Burger Junior, frytki, napój i sos', 465, 41.48, '/images/rewards/junior-box.webp',
    '[{"name":"Yummy Junior","quantity":1,"choice":true,"product_id":"yummy-junior-2b8dd8"},
      {"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"},
      {"name":"PEPSI","quantity":1,"choice":true,"product_id":"ecd9ece3-6bd0-11eb-bdef-525400080521"},
      {"name":"KETCHUP","quantity":1,"choice":true,"product_id":"49015a35-6132-11ed-8bca-525400080621"}]'::jsonb, true, 65),
  ('student_box', 'Student Box', 'SERTASTIC lub CHICKO, frytki i napój', 599, 53.48, '/images/combo.webp',
    '[{"name":"SERTASTIC","quantity":1,"choice":true,"product_id":"8f9d3589-6bcf-11eb-bdef-525400080521"},
      {"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"},
      {"name":"PEPSI","quantity":1,"choice":true,"product_id":"ecd9ece3-6bd0-11eb-bdef-525400080521"}]'::jsonb, true, 80),
  ('chicken_party', 'Chicken Party', '10 nuggetsów, frytki, 2 sosy i napój', 645, 57.47, '/images/rewards/chicken-party.webp',
    '[{"name":"NUGGETSY","quantity":2,"product_id":"70297c89-6bd0-11eb-bdef-525400080521"},
      {"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"},
      {"name":"KETCHUP","quantity":2,"choice":true,"product_id":"49015a35-6132-11ed-8bca-525400080621"},
      {"name":"PEPSI","quantity":1,"choice":true,"product_id":"ecd9ece3-6bd0-11eb-bdef-525400080521"}]'::jsonb, true, 85),
  ('burger_duet', 'Burgerowy Duet', '2 burgery, frytki, 2 sosy i 2 napoje', 1075, 97.97, '/images/rewards/burger-duet.webp',
    '[{"name":"SERTASTIC","quantity":2,"choice":true,"product_id":"8f9d3589-6bcf-11eb-bdef-525400080521"},
      {"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"},
      {"name":"KETCHUP","quantity":2,"choice":true,"product_id":"49015a35-6132-11ed-8bca-525400080621"},
      {"name":"PEPSI","quantity":2,"choice":true,"product_id":"ecd9ece3-6bd0-11eb-bdef-525400080521"}]'::jsonb, true, 90),
  ('friends_box', 'Friends Box', '3 burgery, 2× frytki, krążki, nuggetsy i 3 sosy', 1699, 158.93, '/images/rewards/friends-box.webp',
    '[{"name":"SERTASTIC","quantity":3,"choice":true,"product_id":"8f9d3589-6bcf-11eb-bdef-525400080521"},
      {"name":"FRYTKI CIENKIE","quantity":2,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"},
      {"name":"KRĄŻKI CEBULOWE","quantity":1,"product_id":"aa6195d2-6bd0-11eb-bdef-525400080521"},
      {"name":"NUGGETSY","quantity":1,"product_id":"70297c89-6bd0-11eb-bdef-525400080521"},
      {"name":"KETCHUP","quantity":3,"choice":true,"product_id":"49015a35-6132-11ed-8bca-525400080621"}]'::jsonb, true, 95)
on conflict (key) do update set
  name = excluded.name, note = excluded.note, cost = excluded.cost, menu_value = excluded.menu_value,
  image = excluded.image, items = excluded.items, active = true, sort = excluded.sort;

-- Zestawy zastępują pojedyncze "zestawy" i drobne kombinacje, żeby katalog nie był przeładowany.
update public.loyalty_rewards set active = false
where key in ('combo', 'smash_combo', 'sauce_trio', 'bataty_cheese', 'snack_party');

-- Gry świąteczne: VICE Zestaw -> Zestaw Sztoser Żurawina (burger świąteczny) + Milkshake.
do $$
declare
  sztoser jsonb := '{
    "place": 0,
    "title": "Zestaw Sztoser Żurawina + Milkshake",
    "short": "Zestaw + shake",
    "items": [
      {"name":"Sztoser Żurawina","quantity":1,"product_id":"sztoser-zurawina-368c5a"},
      {"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"},
      {"name":"Milkshake Kinder Bueno","quantity":1,"choice":true,"product_id":"f6933aef-cd99-11ee-8fee-525400080621"}
    ]}'::jsonb;
begin
  update public.christmas_settings set
    prizes = (select jsonb_agg(case when e::text ilike '%vice%' then jsonb_set(sztoser, '{place}', e->'place') else e end order by ord)
              from jsonb_array_elements(prizes) with ordinality as t(e, ord)),
    gift_prizes = (select jsonb_agg(case when e::text ilike '%vice%' then jsonb_set(sztoser, '{place}', e->'place') else e end order by ord)
                   from jsonb_array_elements(gift_prizes) with ordinality as t(e, ord))
  where prizes::text ilike '%vice%' or gift_prizes::text ilike '%vice%';
end $$;

-- Kalendarz, 6 grudnia: frytki karbowane (tylko do 30.11) -> frytki cienkie.
update public.advent_days set
  title = 'Mikołajkowe frytki',
  description = 'Frytki gratis na Mikołajki. Pokaż kod przy ladzie albo wpisz go w zamówieniu.',
  items = '[{"name":"FRYTKI CIENKIE","quantity":1,"product_id":"7fb4c9e9-6bd0-11eb-bdef-525400080521"}]'::jsonb,
  updated_at = now()
where day = 6 and items::text ilike '%karbowan%';
