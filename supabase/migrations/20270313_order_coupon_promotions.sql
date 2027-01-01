-- Support "spend >= min_order_amount -> earn a coupon_amount zł coupon" promotions
-- editable and toggleable in Warsztat, working for both Yummy Club members and guests.

alter table public.promotions
  add column if not exists min_order_amount numeric(10,2),
  add column if not exists coupon_amount numeric(10,2),
  add column if not exists coupon_days integer not null default 7;

alter table public.promotions drop constraint if exists promotions_kind_check;
alter table public.promotions add constraint promotions_kind_check
  check (kind = any (array['percent'::text, 'nth_item'::text, 'next_order'::text, 'order_coupon'::text]));

alter table public.promotions drop constraint if exists promotions_reward_check;
alter table public.promotions add constraint promotions_reward_check
  check (
    (kind = 'percent'::text and discount_percent > 0::numeric)
    or (
      kind = any (array['nth_item'::text, 'next_order'::text])
      and ((reward_price is not null and reward_price >= 0::numeric) or discount_percent > 0::numeric)
    )
    or (
      kind = 'order_coupon'::text
      and min_order_amount is not null
      and min_order_amount >= 1::numeric
      and min_order_amount <= 10000::numeric
      and coupon_amount is not null
      and coupon_amount >= 1::numeric
      and coupon_amount <= 1000::numeric
      and coupon_days >= 1
      and coupon_days <= 365
    )
  );

alter table public.promo_codes
  add column if not exists generated_by_order_id uuid references public.orders(id) on delete cascade;

create index if not exists promo_codes_generated_by_order_idx
  on public.promo_codes (generated_by_order_id)
  where generated_by_order_id is not null;

create table if not exists public.order_coupon_grants (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  promotion_id uuid references public.promotions(id) on delete set null,
  promotion_title text not null,
  min_order_amount numeric(10,2) not null check (min_order_amount >= 1::numeric),
  coupon_amount numeric(10,2) not null check (coupon_amount >= 1::numeric),
  coupon_days integer not null default 7 check (coupon_days between 1 and 365),
  customer_id uuid references public.profiles(id) on delete set null,
  code text,
  promo_code_id uuid references public.promo_codes(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'issued', 'used', 'cancelled')),
  issued_at timestamptz,
  expires_at timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (order_id, promotion_id)
);

create index if not exists order_coupon_grants_order_idx
  on public.order_coupon_grants (order_id);

create index if not exists order_coupon_grants_code_idx
  on public.order_coupon_grants (code)
  where code is not null;

create index if not exists order_coupon_grants_promotion_idx
  on public.order_coupon_grants (promotion_id)
  where promotion_id is not null;

alter table public.order_coupon_grants enable row level security;

drop policy if exists order_coupon_grants_select_own on public.order_coupon_grants;
create policy order_coupon_grants_select_own
  on public.order_coupon_grants
  for select
  to authenticated
  using ((select auth.uid()) = customer_id);

create or replace function private.next_order_coupon_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate text;
begin
  loop
    candidate := 'YUM-' || upper(substr(md5(gen_random_uuid()::text), 1, 5));
    exit when not exists (select 1 from public.reward_redemptions where code = candidate)
      and not exists (select 1 from public.promo_codes where code = candidate)
      and not exists (select 1 from public.employee_discounts where code = candidate)
      and not exists (select 1 from public.order_coupon_grants where code = candidate);
  end loop;
  return candidate;
end;
$$;

create or replace function private.format_coupon_zl(p_amount numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_amount = trunc(p_amount) then trunc(p_amount)::text
    else replace(to_char(p_amount, 'FM999990D00'), '.', ',')
  end;
$$;

create or replace function private.orders_coupon_grants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  g record;
  exp timestamptz;
  new_code text;
  minted_promo_id uuid;
  amount_text text;
  is_club_member boolean;
  old_code text;
  old_promo_id uuid;
begin
  -- Issue pending coupons once the order is actually handed off to the customer.
  if new.status = 'handed_off' and (tg_op = 'INSERT' or old.status is distinct from 'handed_off') then
    is_club_member := new.customer_id is not null
      and exists (select 1 from public.profiles where id = new.customer_id and role = 'klient');

    for g in
      select * from public.order_coupon_grants
      where order_id = new.id and status = 'pending'
      for update
    loop
      exp := now() + make_interval(days => g.coupon_days);
      new_code := private.next_order_coupon_code();
      amount_text := private.format_coupon_zl(g.coupon_amount);
      minted_promo_id := null;

      if is_club_member then
        insert into public.reward_redemptions (
          user_id, reward, cost, code, items, expires_at, discount_type, discount_value
        ) values (
          new.customer_id,
          left('Kupon -' || amount_text || ' zł (' || g.promotion_title || ')', 120),
          0,
          new_code,
          '[]'::jsonb,
          exp,
          'amount',
          g.coupon_amount
        );
      else
        insert into public.promo_codes (
          code, description, reward_type, points, product_id, product_name,
          discount_value, coupon_hours, max_uses, per_user_limit, expires_at,
          active, cost_value, members_only, generated_by_order_id
        ) values (
          new_code,
          left('Kupon -' || amount_text || ' zł (Zamówienie #' || new.number || ')', 120),
          'discount_amount',
          0,
          null,
          '',
          g.coupon_amount,
          least(720, greatest(1, g.coupon_days * 24)),
          1,
          1,
          exp,
          true,
          g.coupon_amount,
          false,
          new.id
        )
        returning id into minted_promo_id;
      end if;

      update public.order_coupon_grants
      set status = 'issued',
          code = new_code,
          promo_code_id = minted_promo_id,
          customer_id = new.customer_id,
          issued_at = now(),
          expires_at = exp,
          used_at = null
      where id = g.id;
    end loop;
    return null;
  end if;

  -- Undo hand-off: revoke still-unused coupons and return the grant to pending.
  if tg_op = 'UPDATE' and old.status = 'handed_off' and new.status is distinct from 'handed_off' then
    for g in
      select * from public.order_coupon_grants
      where order_id = new.id and status = 'issued'
      for update
    loop
      old_code := g.code;
      old_promo_id := g.promo_code_id;

      update public.order_coupon_grants
      set status = case when new.status = 'cancelled' then 'cancelled' else 'pending' end,
          code = null,
          promo_code_id = null,
          issued_at = null,
          expires_at = null
      where id = g.id;

      if old_code is not null then
        delete from public.reward_redemptions where code = old_code;
        delete from public.coupon_uses where code = old_code;
      end if;
      if old_promo_id is not null then
        delete from public.promo_codes where id = old_promo_id and uses_count = 0;
      end if;
    end loop;

    if new.status = 'cancelled' then
      update public.order_coupon_grants
      set status = 'cancelled'
      where order_id = new.id and status = 'pending';
    end if;
    return null;
  end if;

  -- Cancelled before hand-off.
  if tg_op = 'UPDATE' and new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.order_coupon_grants
    set status = 'cancelled'
    where order_id = new.id and status = 'pending';
    return null;
  end if;

  -- Restored from cancelled back into active flow.
  if tg_op = 'UPDATE' and old.status = 'cancelled' and new.status is distinct from 'cancelled' then
    update public.order_coupon_grants
    set status = 'pending'
    where order_id = new.id and status = 'cancelled';
    return null;
  end if;

  return null;
end;
$$;

drop trigger if exists zz_orders_coupon_grants on public.orders;
create trigger zz_orders_coupon_grants
  after insert or update of status, customer_id on public.orders
  for each row
  execute function private.orders_coupon_grants();

create or replace function private.sync_grant_on_reward_redemption()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.order_coupon_grants
    set status = 'used', used_at = now()
    where code = old.code and status = 'issued';
    return old;
  elsif tg_op = 'INSERT' then
    update public.order_coupon_grants
    set status = 'issued', used_at = null
    where code = new.code and status = 'used';
    return new;
  end if;
  return null;
end;
$$;

drop trigger if exists zz_sync_grant_on_reward_redemption on public.reward_redemptions;
create trigger zz_sync_grant_on_reward_redemption
  after insert or delete on public.reward_redemptions
  for each row
  execute function private.sync_grant_on_reward_redemption();

create or replace function private.sync_grant_on_promo_code_use()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.generated_by_order_id is null then
    return null;
  end if;

  if new.uses_count >= coalesce(new.max_uses, 1) and old.uses_count < coalesce(old.max_uses, 1) then
    update public.order_coupon_grants
    set status = 'used', used_at = now()
    where promo_code_id = new.id and status = 'issued';
  elsif new.uses_count = 0 and old.uses_count > 0 then
    update public.order_coupon_grants
    set status = 'issued', used_at = null
    where promo_code_id = new.id and status = 'used';
  end if;
  return null;
end;
$$;

drop trigger if exists zz_sync_grant_on_promo_code_use on public.promo_codes;
create trigger zz_sync_grant_on_promo_code_use
  after update of uses_count on public.promo_codes
  for each row
  execute function private.sync_grant_on_promo_code_use();

-- Seed this week's promotion: spend at least 100 zł (2026-12-15 .. 2026-12-20) -> get 20 zł coupon.
insert into public.promotions (
  title, headline, description, kind, discount_percent, buy_quantity, reward_price,
  min_order_amount, coupon_amount, coupon_days,
  scope, category_ids, product_ids, excluded_product_ids,
  days, start_time, end_time, valid_from, valid_to,
  online, online_pickup_only, in_store, members_only, active, sort
)
select
  'Kupon 20 zł na kolejne zakupy',
  'Zamów za min. 100 zł',
  'Za każde zamówienie od 100 zł otrzymasz kod rabatowy 20 zł ważny przez 7 dni.',
  'order_coupon',
  0,
  1,
  null,
  100,
  20,
  7,
  'all',
  '{}'::text[],
  '{}'::text[],
  '{}'::text[],
  '{1,2,3,4,5,6,7}'::smallint[],
  null,
  null,
  '2026-12-15',
  '2026-12-20',
  true,
  false,
  true,
  false,
  true,
  0
where not exists (
  select 1 from public.promotions
  where kind = 'order_coupon'
    and valid_from = '2026-12-15'
    and valid_to = '2026-12-20'
);
