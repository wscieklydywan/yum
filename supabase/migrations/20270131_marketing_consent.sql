-- Zgoda na maile marketingowe (pytamy przed prośbą o powiadomienia). null = jeszcze nie pytaliśmy.
alter table public.profiles
  add column if not exists email_marketing_consent boolean,
  add column if not exists email_marketing_consent_at timestamptz;

create index if not exists profiles_email_marketing_consent_idx
  on public.profiles (email_marketing_consent) where role = 'klient';
