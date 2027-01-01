-- Step 2: apply only after the code that writes and reads 'Na miejscu' is deployed.
-- Relabels history, normalises any late 'Stacjonarnie' from cached old clients and drops the old value from the check.

create or replace function private.orders_normalize_type()
 returns trigger
 language plpgsql
 set search_path to ''
as $$
begin
  if new.type = 'Stacjonarnie' then new.type := 'Na miejscu'; end if;
  return new;
end $$;

drop trigger if exists aa_orders_normalize_type on public.orders;
create trigger aa_orders_normalize_type before insert or update of type on public.orders
  for each row execute function private.orders_normalize_type();

-- Plain relabel of history: skip workflow/permission/broadcast triggers for this one statement, then bump the stats version by hand.
alter table public.orders disable trigger user;
update public.orders set type = 'Na miejscu' where type = 'Stacjonarnie';
alter table public.orders enable trigger user;
select nextval('private.analytics_version_seq');

alter table public.orders drop constraint if exists orders_type_check;
alter table public.orders add constraint orders_type_check check (type = any (array['Dostawa', 'Odbiór osobisty', 'Na miejscu']));
