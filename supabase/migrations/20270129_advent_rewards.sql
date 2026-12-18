-- Nagrody kalendarza adwentowego 2026 (24 okienka) – tylko prawdziwe pozycje z menu.
-- Budżet na klienta, który otworzy wszystkie 24 okienka: 110 Stars (≈ 8,80 zł w menu) + 8 kuponów na jedzenie
-- (≈ 63 zł w menu, ≈ 19 zł surowca, każdy wymaga wizyty) + 2 × 10% rabatu.
-- Bezpieczniki: 1 okienko dziennie, bez nadrabiania (allow_late = false), kupony ważne 7 dni.

insert into public.advent_days (day, kind, title, description, stars, items, discount_type, discount_value, color) values
  (1,  'stars',    '10 Stars na dobry początek', 'Stars trafiły od razu na Twoje konto.', 10, '[]', null, null, 'gold'),
  (2,  'stars',    '5 Stars', 'Stars trafiły od razu na Twoje konto.', 5, '[]', null, null, 'gold'),
  (3,  'food',     'Sos do wyboru gratis', 'Dobierz sos do zamówienia. Pokaż kod przy ladzie albo wpisz go w zamówieniu.', 0,
        '[{"name":"KETCHUP","choice":true,"quantity":1,"product_id":"49015a35-6132-11ed-8bca-525400080621"}]', null, null, 'red'),
  (4,  'stars',    '5 Stars', 'Stars trafiły od razu na Twoje konto.', 5, '[]', null, null, 'gold'),
  (5,  'discount', '10% rabatu na zamówienie', 'Jednorazowy rabat na całe zamówienie. Ważny 7 dni.', 0, '[]', 'percent', 10, 'green'),
  (6,  'food',     'Mikołajkowe frytki karbowane', 'Frytki karbowane gratis na Mikołajki. Pokaż kod przy ladzie albo wpisz go w zamówieniu.', 0,
        '[{"name":"Frytki karbowane","quantity":1,"product_id":"frytki-karbowane-8f6eb1"}]', null, null, 'red'),
  (7,  'stars',    '10 Stars', 'Stars trafiły od razu na Twoje konto.', 10, '[]', null, null, 'gold'),
  (8,  'stars',    '5 Stars', 'Stars trafiły od razu na Twoje konto.', 5, '[]', null, null, 'gold'),
  (9,  'food',     'Sos do wyboru gratis', 'Dobierz sos do zamówienia. Pokaż kod przy ladzie albo wpisz go w zamówieniu.', 0,
        '[{"name":"KETCHUP","choice":true,"quantity":1,"product_id":"49015a35-6132-11ed-8bca-525400080621"}]', null, null, 'red'),
  (10, 'stars',    '15 Stars', 'Stars trafiły od razu na Twoje konto.', 15, '[]', null, null, 'gold'),
  (11, 'stars',    '5 Stars', 'Stars trafiły od razu na Twoje konto.', 5, '[]', null, null, 'gold'),
  (12, 'food',     'Pepsi gratis', 'Napój do zamówienia na nasz koszt. Pokaż kod przy ladzie albo wpisz go w zamówieniu.', 0,
        '[{"name":"PEPSI","choice":true,"quantity":1,"product_id":"ecd9ece3-6bd0-11eb-bdef-525400080521"}]', null, null, 'red'),
  (13, 'stars',    '5 Stars', 'Stars trafiły od razu na Twoje konto.', 5, '[]', null, null, 'gold'),
  (14, 'stars',    '10 Stars', 'Stars trafiły od razu na Twoje konto.', 10, '[]', null, null, 'gold'),
  (15, 'discount', '10% rabatu na zamówienie', 'Jednorazowy rabat na całe zamówienie. Ważny 7 dni.', 0, '[]', 'percent', 10, 'green'),
  (16, 'stars',    '5 Stars', 'Stars trafiły od razu na Twoje konto.', 5, '[]', null, null, 'gold'),
  (17, 'food',     'Ciasto czekoladowe gratis', 'Słodki deser do zamówienia. Pokaż kod przy ladzie albo wpisz go w zamówieniu.', 0,
        '[{"name":"Ciasto czekoladowe","quantity":1,"product_id":"ciasto-czekoladowe-a38bc2"}]', null, null, 'red'),
  (18, 'stars',    '10 Stars', 'Stars trafiły od razu na Twoje konto.', 10, '[]', null, null, 'gold'),
  (19, 'stars',    '5 Stars', 'Stars trafiły od razu na Twoje konto.', 5, '[]', null, null, 'gold'),
  (20, 'food',     'Krążki cebulowe gratis', 'Porcja krążków do zamówienia. Pokaż kod przy ladzie albo wpisz go w zamówieniu.', 0,
        '[{"name":"KRĄŻKI CEBULOWE","quantity":1,"product_id":"aa6195d2-6bd0-11eb-bdef-525400080521"}]', null, null, 'red'),
  (21, 'stars',    '15 Stars', 'Stars trafiły od razu na Twoje konto.', 15, '[]', null, null, 'gold'),
  (22, 'stars',    '5 Stars', 'Stars trafiły od razu na Twoje konto.', 5, '[]', null, null, 'gold'),
  (23, 'food',     'Sos do wyboru gratis', 'Dobierz sos do zamówienia. Pokaż kod przy ladzie albo wpisz go w zamówieniu.', 0,
        '[{"name":"KETCHUP","choice":true,"quantity":1,"product_id":"49015a35-6132-11ed-8bca-525400080621"}]', null, null, 'red'),
  (24, 'food',     'Wigilijne churros gratis', 'Churros łezka 4 szt. na święta. Pokaż kod przy ladzie albo wpisz go w zamówieniu.', 0,
        '[{"name":"Churros łezka 4szt","quantity":1,"product_id":"1b0832a7-b433-11f1-8d3d-525400080621"}]', null, null, 'red')
on conflict (day) do update set
  kind = excluded.kind, title = excluded.title, description = excluded.description, stars = excluded.stars,
  items = excluded.items, discount_type = excluded.discount_type, discount_value = excluded.discount_value,
  color = excluded.color, updated_at = now();

update public.advent_settings set days = 24, allow_late = false, coupon_valid_days = 7, updated_at = now() where id = 1;
