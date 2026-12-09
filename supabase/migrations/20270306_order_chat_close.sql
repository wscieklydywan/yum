-- Ręczne zamknięcie czatu przez bar: wiadomości, odczyty i zgłoszenie są usuwane od razu,
-- a znacznik closed_at blokuje ponowne otwarcie. Wiersz znika przy nocnym sprzątaniu (po 24 h).
alter table public.order_chat_blocks add column if not exists closed_at timestamptz;
alter table public.order_chat_blocks add column if not exists closed_by uuid references auth.users (id) on delete set null;
