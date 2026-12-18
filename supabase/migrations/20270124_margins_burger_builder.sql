-- Target margin used for price suggestions and low-margin warnings in the workshop.
alter table public.restaurant_settings
  add column if not exists target_margin_percent numeric(5,2) not null default 65
  check (target_margin_percent >= 0 and target_margin_percent <= 95);

-- Burger configurator ("stwórz własnego burgera"). Disabled by default; configured in the workshop.
create table if not exists public.burger_builder_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  title text not null default 'Stwórz własnego burgera',
  description text not null default '',
  base_price numeric(10,2) not null default 0 check (base_price >= 0),
  base_ingredient_cost numeric(10,2) not null default 0 check (base_ingredient_cost >= 0),
  updated_at timestamptz not null default now()
);
insert into public.burger_builder_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.burger_builder_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  min_select int not null default 0 check (min_select >= 0),
  max_select int check (max_select is null or max_select >= 1),
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.burger_builder_options (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.burger_builder_groups(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  price numeric(10,2) not null default 0 check (price >= 0),
  ingredient_id uuid references public.cost_ingredients(id) on delete set null,
  quantity numeric(12,3) check (quantity is null or quantity > 0),
  custom_cost numeric(10,2) check (custom_cost is null or custom_cost >= 0),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists burger_builder_options_group_idx on public.burger_builder_options(group_id);

alter table public.burger_builder_settings enable row level security;
alter table public.burger_builder_groups enable row level security;
alter table public.burger_builder_options enable row level security;

insert into public.burger_builder_groups (name, min_select, max_select, sort)
select * from (values
  ('Bułka', 1, 1, 0), ('Mięso', 1, 3, 1), ('Ser', 0, 2, 2), ('Sosy', 0, 2, 3), ('Warzywa', 0, null::int, 4), ('Dodatki', 0, 4, 5)
) as seed(name, min_select, max_select, sort)
where not exists (select 1 from public.burger_builder_groups);
