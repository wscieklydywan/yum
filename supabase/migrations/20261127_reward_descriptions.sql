-- Opis nagrody pokazywany w szczegółach kuponu oraz notatki z realnymi nazwami z menu.

alter table public.loyalty_rewards
  add column if not exists description text not null default '' check (char_length(description) <= 400);

update public.loyalty_rewards set note = v.note, description = v.description
from (values
  ('sauce', 'KETCHUP, BBQ, czosnkowy, burgerowy i inne', 'Dowolny sos z naszego menu do Twojego zamówienia. Wybierasz go przy odbiorze albo w uwagach do zamówienia.'),
  ('double', 'Do burgera SINGLE z zamówienia', 'Podwójne mięso w burgerze z Twojego zamówienia. Działa z każdym burgerem, który ma wersję DOUBLE, np. SERTASTIC, BOSSKI czy Sztoser.'),
  ('drink', 'PEPSI, 7UP, lemoniada lub woda 0,5 l', 'Zimny napój 0,5 l z menu. Do wyboru każdy napój w cenie 8,50 zł.'),
  ('fries', 'FRYTKI CIENKIE, porcja', 'Pełna porcja naszych frytek cienkich, prosto z frytownicy.'),
  ('rings', 'KRĄŻKI CEBULOWE, porcja', 'Chrupiące krążki cebulowe w panierce. Świetnie pasują do sosu BBQ.'),
  ('nuggets', 'NUGGETSY, 5 szt.', 'Pięć soczystych nuggetsów z kurczaka w chrupiącej panierce.'),
  ('burger', 'SERTASTIC w wersji SINGLE', 'Nasz klasyk: wołowina, podwójny ser cheddar, ogórek, cebula i sos. Wersja SINGLE.'),
  ('junior_box', 'Burger Junior, frytki, napój i sos', 'Zestaw dla małych głodomorów: dowolny burger Junior, frytki cienkie, napój 0,5 l i sos.'),
  ('sweet_duo', 'MILKSHAKE i Churros łezka 4 szt.', 'Na deser: klasyczny milkshake i cztery churros. Dobre na zakończenie albo zamiast obiadu.'),
  ('student_box', 'SERTASTIC lub CHICKO, frytki i napój', 'Pełny obiad: burger SERTASTIC albo CHICKO, frytki cienkie i napój 0,5 l do wyboru.'),
  ('chicken_party', '2× NUGGETSY, frytki, 2 sosy i napój', 'Dziesięć nuggetsów, porcja frytek cienkich, dwa sosy i napój 0,5 l. Dla fanów kurczaka.'),
  ('burger_duet', '2× SERTASTIC lub CHICKO, frytki, 2 sosy, 2 napoje', 'Zestaw na dwie osoby: dwa burgery SERTASTIC albo CHICKO (możesz je mieszać), frytki cienkie, dwa sosy i dwa napoje 0,5 l.'),
  ('friends_box', '3× SERTASTIC lub CHICKO, 2× frytki, krążki, nuggetsy, 3 sosy', 'Na spotkanie ze znajomymi: trzy burgery SERTASTIC albo CHICKO, dwie porcje frytek, krążki cebulowe, nuggetsy i trzy sosy.')
) as v(key, note, description)
where public.loyalty_rewards.key = v.key;
