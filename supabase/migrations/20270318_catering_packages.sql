-- Editable & toggleable catering boxes (Party Box, Business Box) + real-time Bar notifications.
create table if not exists public.catering_packages (
  slug text primary key,
  group_id text not null check (group_id in ('party', 'business')),
  name text not null,
  audience text not null,
  price numeric(10,2) not null check (price >= 0),
  burgers integer not null check (burgers >= 1 and burgers <= 200),
  items jsonb not null default '[]'::jsonb,
  image text not null default '/images/rewards/friends-box.webp',
  featured boolean not null default false,
  status text not null default 'active' check (status in ('active', 'coming_soon', 'hidden')),
  sort integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.catering_packages enable row level security;

insert into public.catering_packages (slug, group_id, name, audience, price, burgers, items, image, featured, status, sort)
values
  (
    'party-box',
    'party',
    'Party Box',
    'Dla 3-4 osób',
    150,
    4,
    '["4 mini burgery (4 różne smaki)","4 panierowane polędwiczki","15 nuggetsów","400 g cienkich frytek"]'::jsonb,
    '/images/rewards/friends-box.webp',
    false,
    'active',
    10
  ),
  (
    'party-box-x2',
    'party',
    'Party Box ×2',
    'Dla 6-8 osób',
    270,
    8,
    '["8 mini burgerów (8 różnych smaków)","8 panierowanych polędwiczek","30 nuggetsów","800 g cienkich frytek"]'::jsonb,
    '/images/rewards/snack-party.webp',
    true,
    'active',
    20
  ),
  (
    'business-s',
    'business',
    'Business Box S',
    'Dla 8-10 osób',
    349,
    10,
    '["10 mniejszych burgerów","10 panierowanych polędwiczek","30 nuggetsów","1 kg cienkich frytek","15 paluszków mozzarella","25 krążków cebulowych","5 sosów do wyboru"]'::jsonb,
    '/images/rewards/chicken-party.webp',
    false,
    'coming_soon',
    30
  ),
  (
    'business-m',
    'business',
    'Business Box M',
    'Dla 16-20 osób',
    679,
    20,
    '["20 mniejszych burgerów","20 panierowanych polędwiczek","60 nuggetsów","2 kg cienkich frytek","30 paluszków mozzarella","50 krążków cebulowych","10 sosów do wyboru"]'::jsonb,
    '/images/rewards/burger-duet.webp',
    true,
    'coming_soon',
    40
  ),
  (
    'business-l',
    'business',
    'Business Box L',
    'Dla 24-30 osób',
    999,
    30,
    '["30 mniejszych burgerów","30 panierowanych polędwiczek","90 nuggetsów","3 kg cienkich frytek","45 paluszków mozzarella","75 krążków cebulowych","15 sosów do wyboru"]'::jsonb,
    '/images/rewards/smash-combo.webp',
    false,
    'coming_soon',
    50
  )
on conflict (slug) do nothing;

do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'broadcast_workshop_refresh') then
    drop trigger if exists catering_reservations_workshop_broadcast on public.catering_reservations;
    create trigger catering_reservations_workshop_broadcast
      after insert or update or delete on public.catering_reservations
      for each statement execute function private.broadcast_workshop_refresh('workshop:catering');

    drop trigger if exists catering_packages_workshop_broadcast on public.catering_packages;
    create trigger catering_packages_workshop_broadcast
      after insert or update or delete on public.catering_packages
      for each statement execute function private.broadcast_workshop_refresh('workshop:catering');
  end if;
end $$;
