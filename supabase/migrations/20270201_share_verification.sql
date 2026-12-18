-- Facebook share task: verified by distinct visitors who open the customer's personal link, not by clicking "share".

create table if not exists public.christmas_share_links (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.christmas_share_visits (
  id bigint generated always as identity primary key,
  code text not null references public.christmas_share_links (code) on delete cascade,
  visitor_hash text not null,
  created_at timestamptz not null default now(),
  unique (code, visitor_hash)
);

alter table public.christmas_share_links enable row level security;
alter table public.christmas_share_visits enable row level security;

drop policy if exists "own share link" on public.christmas_share_links;
create policy "own share link" on public.christmas_share_links for select to authenticated using (user_id = auth.uid());

create or replace function public.christmas_share_link()
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  result text;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select code into result from public.christmas_share_links where user_id = uid;
  if result is not null then return result; end if;
  loop
    result := lower(substr(md5(gen_random_uuid()::text), 1, 8));
    exit when not exists (select 1 from public.christmas_share_links where code = result);
  end loop;
  insert into public.christmas_share_links (user_id, code) values (uid, result);
  return result;
end;
$$;

revoke all on function public.christmas_share_link() from public, anon;
grant execute on function public.christmas_share_link() to authenticated;

-- Called only by the server route with the service role; the visitor hash is an HMAC of the visitor IP.
create or replace function public.christmas_record_share_visit(p_code text, p_visitor text, p_viewer uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare
  owner uuid;
begin
  select user_id into owner from public.christmas_share_links where code = p_code;
  if owner is null or owner = p_viewer then return false; end if;
  insert into public.christmas_share_visits (code, visitor_hash) values (p_code, p_visitor) on conflict do nothing;
  return found;
end;
$$;

revoke all on function public.christmas_record_share_visit(text, text, uuid) from public, anon, authenticated;
grant execute on function public.christmas_record_share_visit(text, text, uuid) to service_role;

alter table public.christmas_challenges drop constraint if exists christmas_challenges_verify_check;
alter table public.christmas_challenges add constraint christmas_challenges_verify_check
  check (verify in ('push','install','orders','game','gift','honor','advent','big_order','share'));

update public.christmas_challenges
set verify = 'share', target = 3,
    description = 'Udostępnij swój link na Facebooku. Stars wpadną, gdy wejdą w niego 3 różne osoby.'
where key = 'share';

create or replace function private.christmas_progress(uid uuid, c public.christmas_challenges, s public.christmas_settings)
returns integer
language plpgsql
stable security definer
set search_path to ''
as $$
begin
  if c.verify = 'push' then
    return case when exists (select 1 from public.public_push_subscriptions where user_id = uid) then 1 else 0 end;
  elsif c.verify = 'install' then
    return case when exists (select 1 from public.app_installs where user_id = uid) then 1 else 0 end;
  elsif c.verify = 'orders' then
    return (select count(*) from public.orders o
      where o.customer_id = uid and o.status = 'handed_off'
        and o.created_at >= s.starts_at and o.created_at < s.ends_at)::int;
  elsif c.verify = 'big_order' then
    return (select count(*) from public.orders o
      where o.customer_id = uid and o.status = 'handed_off' and o.total >= c.threshold
        and o.created_at >= s.starts_at and o.created_at < s.ends_at)::int;
  elsif c.verify in ('game','gift') then
    return (select coalesce(max(score), 0) from public.christmas_games
      where user_id = uid and game = case when c.verify = 'gift' then 'gift' else 'stack' end
        and finished_at is not null and not flagged);
  elsif c.verify = 'advent' then
    return (select count(*) from public.advent_claims where user_id = uid)::int;
  elsif c.verify = 'share' then
    return (select count(*) from public.christmas_share_visits v
      join public.christmas_share_links l on l.code = v.code
      where l.user_id = uid and v.created_at >= s.starts_at and v.created_at < s.ends_at)::int;
  end if;
  return 0;
end;
$$;
