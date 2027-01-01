-- Menu product bundled components (split sets/boxes across stations & VAT rates)
alter table public.menu_products
  add column if not exists components jsonb not null default '[]'::jsonb;

-- Per-part VAT letters & optional price split on modifier options (e.g. "Pepsi + frytki")
alter table public.menu_modifier_options
  add column if not exists vats text[],
  add column if not exists part_prices numeric[];

-- Geocoded distance on catering reservations so the workshop sees km next to the address
alter table public.catering_reservations
  add column if not exists distance_km numeric(5,1);

-- Pre-configure bundled components for active set/box menu products
update public.menu_products
set components = '[
  {"name":"Burger Święta u Bacy","station":"kitchen","vat":"B"},
  {"name":"Ziołowe ziemniaczki","station":"kitchen","vat":"B"},
  {"name":"Xmas Soda","station":"cashier","vat":"A","price":8.5}
]'::jsonb
where id = 'zestaw-swieta-u-bacy-0bd587'
  and (components is null or components = '[]'::jsonb);

update public.menu_products
set components = '[
  {"name":"Polędwiczki z kurczaka","station":"kitchen","vat":"B"},
  {"name":"Nuggetsy","station":"kitchen","vat":"B"},
  {"name":"Frytki cienkie","station":"kitchen","vat":"B"}
]'::jsonb
where id = 'f577d650-6be9-11f1-8ad9-525400080621'
  and (components is null or components = '[]'::jsonb);

update public.menu_products
set components = '[
  {"name":"Polędwiczki z kurczaka (duże)","station":"kitchen","vat":"B"},
  {"name":"Nuggetsy (duże)","station":"kitchen","vat":"B"},
  {"name":"Frytki cienkie (duże)","station":"kitchen","vat":"B"}
]'::jsonb
where id = '0017ff65-6beb-11f1-8ad9-525400080621'
  and (components is null or components = '[]'::jsonb);

update public.menu_products
set components = '[
  {"name":"Nuggetsy 5 szt.","station":"kitchen","vat":"B"},
  {"name":"Burger Chicko Junior","station":"kitchen","vat":"B"}
]'::jsonb
where id = '5705c331-079d-11ef-8fee-525400080621'
  and (components is null or components = '[]'::jsonb);

-- Set accurate VAT rates for drink and set modifiers
update public.menu_modifier_options
set vats = array['A']
where group_id in ('napoj', 'kawa', 'napoj_box')
  and vats is null;

update public.menu_modifier_options
set vats = array['B']
where group_id = 'milkshake'
  and vats is null;

update public.menu_modifier_options
set
  vats = array['A', 'B'],
  part_prices = case
    when price_delta > 0 then array[round((price_delta / 2.0)::numeric, 2), price_delta - round((price_delta / 2.0)::numeric, 2)]
    else array[5.0, 0.0]
  end
where group_id in ('zestaw_11', 'zestaw_10', 'zestaw_junior', 'napoj_zestaw_5')
  and vats is null;
