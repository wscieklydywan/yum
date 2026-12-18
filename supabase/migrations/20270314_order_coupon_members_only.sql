-- Restrict "order_coupon" promotions exclusively to Yummy Club members (no guest issuance).
-- Guests still see the promotion in cart/home as an incentive to sign up.

update public.promotions
set members_only = true,
    description = 'Dla klubowiczów Yummy Club: za każde zamówienie od 100 zł otrzymasz kupon 20 zł ważny przez 7 dni.',
    updated_at = now()
where kind = 'order_coupon';

alter table public.promotions drop constraint if exists promotions_members_only_check;
alter table public.promotions add constraint promotions_members_only_check
  check (kind <> 'order_coupon'::text or members_only = true);

-- Ensure DB trigger only ever mints coupons for verified Yummy Club members (customer_id IS NOT NULL).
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
  amount_text text;
  is_club_member boolean;
  old_code text;
begin
  if new.status = 'handed_off' and (tg_op = 'INSERT' or old.status is distinct from 'handed_off') then
    is_club_member := new.customer_id is not null
      and exists (select 1 from public.profiles where id = new.customer_id and role = 'klient');

    if not is_club_member then
      return null;
    end if;

    for g in
      select * from public.order_coupon_grants
      where order_id = new.id and status = 'pending'
      for update
    loop
      exp := now() + make_interval(days => g.coupon_days);
      new_code := private.next_order_coupon_code();
      amount_text := private.format_coupon_zl(g.coupon_amount);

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

      update public.order_coupon_grants
      set status = 'issued',
          code = new_code,
          promo_code_id = null,
          customer_id = new.customer_id,
          issued_at = now(),
          expires_at = exp,
          used_at = null
      where id = g.id;
    end loop;
    return null;
  end if;

  if tg_op = 'UPDATE' and old.status = 'handed_off' and new.status is distinct from 'handed_off' then
    for g in
      select * from public.order_coupon_grants
      where order_id = new.id and status = 'issued'
      for update
    loop
      old_code := g.code;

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
    end loop;

    if new.status = 'cancelled' then
      update public.order_coupon_grants
      set status = 'cancelled'
      where order_id = new.id and status = 'pending';
    end if;
    return null;
  end if;

  if tg_op = 'UPDATE' and new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.order_coupon_grants
    set status = 'cancelled'
    where order_id = new.id and status = 'pending';
    return null;
  end if;

  if tg_op = 'UPDATE' and old.status = 'cancelled' and new.status is distinct from 'cancelled' then
    update public.order_coupon_grants
    set status = 'pending'
    where order_id = new.id and status = 'cancelled';
    return null;
  end if;

  return null;
end;
$$;
