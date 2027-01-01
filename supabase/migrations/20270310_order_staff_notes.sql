-- Internal staff remarks on an order. Kept out of public.orders on purpose: customers can SELECT their own
-- order rows, so any column there would be visible to them. This table is readable by staff only.
create table if not exists public.order_staff_notes (
  order_id uuid primary key references public.orders(id) on delete cascade,
  note text not null check (char_length(note) between 1 and 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index if not exists order_staff_notes_updated_at_idx on public.order_staff_notes (updated_at desc);

alter table public.order_staff_notes enable row level security;

revoke all on public.order_staff_notes from anon;
revoke insert, update, delete, truncate on public.order_staff_notes from authenticated;
grant select on public.order_staff_notes to authenticated;

drop policy if exists order_staff_notes_staff_select on public.order_staff_notes;
create policy order_staff_notes_staff_select on public.order_staff_notes
  for select to authenticated
  using ((select private.user_role()) = any (array['admin', 'szef', 'kuchnia', 'kelner']));

drop trigger if exists order_staff_notes_broadcast on public.order_staff_notes;
create trigger order_staff_notes_broadcast after insert or update or delete on public.order_staff_notes
  for each statement execute function private.broadcast_workshop_refresh('workshop:staff-notes');

drop policy if exists workshop_broadcast_read on realtime.messages;
create policy workshop_broadcast_read on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast' and (
      ((select realtime.topic()) = 'workshop:orders' and (select private.user_role()) = any (array['admin', 'szef', 'kuchnia', 'kelner']))
      or ((select realtime.topic()) = 'workshop:delivery' and (select private.user_role()) = 'kierowca')
      or ((select realtime.topic()) = any (array['workshop:menu', 'workshop:settings']) and (select private.user_role()) = any (array['admin', 'szef', 'kuchnia', 'kelner', 'kierowca']))
      or ((select realtime.topic()) = 'workshop:points' and (select private.user_role()) = any (array['admin', 'szef', 'kelner']))
      or ((select realtime.topic()) = 'workshop:reviews' and (select private.user_role()) = any (array['admin', 'szef']))
      or ((select realtime.topic()) = 'workshop:chat' and (select private.user_role()) = any (array['admin', 'szef', 'kelner', 'kierowca']))
      or ((select realtime.topic()) = 'workshop:staff-notes' and (select private.user_role()) = any (array['admin', 'szef', 'kuchnia', 'kelner']))
    )
  );
