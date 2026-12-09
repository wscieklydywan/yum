-- Customer-side cancellation, staff acknowledgement per station, stored discount breakdown.
alter table public.orders
  add column if not exists cancelled_by text check (cancelled_by in ('staff', 'customer')),
  add column if not exists cancel_ack_bar_at timestamptz,
  add column if not exists cancel_ack_kitchen_at timestamptz,
  add column if not exists discount_breakdown jsonb;

create index if not exists orders_customer_cancel_pending_idx on public.orders (cancelled_at)
  where status = 'cancelled' and cancelled_by = 'customer' and (cancel_ack_bar_at is null or cancel_ack_kitchen_at is null);

CREATE OR REPLACE FUNCTION public.workshop_order_action(p_order_id uuid, p_action text, p_index integer DEFAULT NULL::integer, p_value text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor_role text := coalesce((select private.user_role()), '');
  current_order public.orders%rowtype;
  item jsonb;
  item_station text;
begin
  if actor_role not in ('admin', 'szef', 'kelner', 'kuchnia', 'kierowca') then
    raise exception 'Brak uprawnień.' using errcode = '42501';
  end if;

  select * into current_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Zamówienie nie istnieje.' using errcode = 'P0002';
  end if;

  if actor_role = 'kierowca' and current_order.type <> 'Dostawa' then
    raise exception 'Kierowca obsługuje tylko dowozy.' using errcode = '42501';
  end if;

  perform set_config('app.workshop_action', 'on', true);

  if p_index is not null then
    item := current_order.items -> p_index;
    if item is null then
      raise exception 'Pozycja nie istnieje.' using errcode = '22023';
    end if;
    item_station := coalesce(item->>'station', 'kitchen');
  end if;

  case p_action
    when 'accept' then
      if actor_role not in ('admin', 'szef', 'kelner') or current_order.status <> 'new' then
        raise exception 'Nie można zaakceptować tego zamówienia.' using errcode = '42501';
      end if;
      update public.orders set status = 'preparing', started_at = now() where id = p_order_id;

    when 'toggle_item' then
      if current_order.status not in ('preparing', 'ready')
        or (item_station = 'kitchen' and actor_role not in ('admin', 'szef', 'kuchnia'))
        or (item_station = 'cashier' and actor_role not in ('admin', 'szef', 'kelner')) then
        raise exception 'Nie można zmienić tej pozycji.' using errcode = '42501';
      end if;
      update public.orders
      set items = jsonb_set(items, array[p_index::text], (items -> p_index) - 'problem' || jsonb_build_object('done', p_value = 'true'))
      where id = p_order_id;

    when 'report_problem' then
      if current_order.status not in ('preparing', 'ready')
        or (item_station = 'kitchen' and actor_role not in ('admin', 'szef', 'kuchnia'))
        or (item_station = 'cashier' and actor_role not in ('admin', 'szef', 'kelner')) then
        raise exception 'Nie można zgłosić problemu.' using errcode = '42501';
      end if;
      update public.orders
      set items = jsonb_set(items, array[p_index::text], (items -> p_index) || jsonb_build_object('problem', left(coalesce(nullif(trim(p_value), ''), 'Problem'), 120), 'done', false))
      where id = p_order_id;

    when 'resolve_problem' then
      if actor_role not in ('admin', 'szef', 'kelner') then
        raise exception 'Problem rozwiązuje bar.' using errcode = '42501';
      end if;
      update public.orders set items = jsonb_set(items, array[p_index::text], (items -> p_index) - 'problem') where id = p_order_id;

    when 'cancel_item' then
      if actor_role not in ('admin', 'szef', 'kelner') or current_order.status not in ('new', 'preparing', 'ready') then
        raise exception 'Pozycję anuluje bar.' using errcode = '42501';
      end if;
      update public.orders
      set items = jsonb_set(items, array[p_index::text], (items -> p_index) - 'problem' || jsonb_build_object('cancelled', p_value <> 'false'))
      where id = p_order_id;

    when 'start_delivery' then
      if actor_role not in ('admin', 'szef', 'kelner', 'kierowca') or current_order.type <> 'Dostawa' or current_order.status <> 'ready' then
        raise exception 'Zamówienie nie jest gotowe do wyjazdu.' using errcode = '42501';
      end if;
      if current_order.out_for_delivery_at is not null then
        raise exception 'To zamówienie jest już w trasie.' using errcode = '42501';
      end if;
      update public.orders
      set out_for_delivery_at = now(), driver_id = auth.uid(), delivery_note = null
      where id = p_order_id;

    when 'return_delivery' then
      if actor_role not in ('admin', 'szef', 'kelner', 'kierowca') or current_order.status <> 'ready' or current_order.out_for_delivery_at is null then
        raise exception 'To zamówienie nie jest w trasie.' using errcode = '42501';
      end if;
      update public.orders
      set out_for_delivery_at = null, driver_id = null, delivery_note = left(nullif(trim(p_value), ''), 200)
      where id = p_order_id;

    when 'hand_off' then
      if actor_role not in ('admin', 'szef', 'kelner', 'kierowca') or current_order.status <> 'ready' then
        raise exception 'Zamówienie nie jest gotowe do wydania.' using errcode = '42501';
      end if;
      if actor_role = 'kierowca' and current_order.out_for_delivery_at is null then
        raise exception 'Najpierw oznacz, że jedziesz z tym zamówieniem.' using errcode = '42501';
      end if;
      update public.orders set status = 'handed_off', handed_off_at = now() where id = p_order_id;

    when 'undo_hand_off' then
      if actor_role not in ('admin', 'szef', 'kelner') or current_order.status <> 'handed_off' then
        raise exception 'Tego wydania nie można cofnąć.' using errcode = '42501';
      end if;
      update public.orders set status = 'ready', handed_off_at = null, out_for_delivery_at = null, driver_id = null where id = p_order_id;

    when 'cancel_order' then
      if actor_role not in ('admin', 'szef', 'kelner') or current_order.status not in ('new', 'preparing', 'ready') then
        raise exception 'Zamówienie anuluje bar.' using errcode = '42501';
      end if;
      if exists (
        select 1 from jsonb_array_elements(current_order.items) as entry
        where coalesce((entry->>'receipted')::int, 0) > coalesce((entry->>'refunded')::int, 0)
      ) then
        raise exception 'Paragon jest już wydrukowany – najpierw zrób zwrot.' using errcode = '42501';
      end if;
      update public.orders
      set status = 'cancelled', cancelled_from = current_order.status, cancelled_at = now(), cancel_reason = left(nullif(trim(p_value), ''), 200),
          cancelled_by = 'staff', cancel_ack_bar_at = now(), cancel_ack_kitchen_at = now()
      where id = p_order_id;

    when 'restore_order' then
      if actor_role not in ('admin', 'szef', 'kelner') or current_order.status <> 'cancelled' then
        raise exception 'Tego zamówienia nie można przywrócić.' using errcode = '42501';
      end if;
      update public.orders
      set status = case when coalesce(current_order.cancelled_from, 'new') = 'new' then 'new' else 'preparing' end,
          cancelled_from = null, cancelled_at = null, cancel_reason = null,
          cancelled_by = null, cancel_ack_bar_at = null, cancel_ack_kitchen_at = null
      where id = p_order_id;

    when 'ack_customer_cancel' then
      if current_order.status <> 'cancelled' or current_order.cancelled_by is distinct from 'customer' then
        raise exception 'To zamówienie nie czeka na potwierdzenie.' using errcode = '22023';
      end if;
      if p_value = 'kitchen' then
        update public.orders set cancel_ack_kitchen_at = coalesce(cancel_ack_kitchen_at, now()) where id = p_order_id;
      else
        update public.orders set cancel_ack_bar_at = coalesce(cancel_ack_bar_at, now()) where id = p_order_id;
      end if;

    else
      raise exception 'Nieznana akcja.' using errcode = '22023';
  end case;
end;
$function$;

CREATE OR REPLACE FUNCTION private.workshop_order_row(o public.orders)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
  from jsonb_each(to_jsonb(o)) e
  where e.key = any (array[
    'id', 'number', 'status', 'type', 'customer', 'phone', 'address', 'postcode', 'items', 'note', 'eta',
    'scheduled_for', 'paused', 'handed_off', 'created_at', 'ready_at', 'handed_off_at', 'cancelled_at',
    'cancelled_from', 'cancel_reason', 'source', 'discount', 'delivery_fee', 'total', 'payment_method',
    'paid_at', 'receipt_payment_method', 'cash_received_grosze', 'payment_split', 'buyer_nip', 'pending_receipt_id',
    'pending_receipt_at', 'distance_km', 'preferred_payment', 'customer_id', 'out_for_delivery_at', 'driver_id', 'delivery_note',
    'customer_tier', 'cancelled_by', 'cancel_ack_bar_at', 'cancel_ack_kitchen_at', 'discount_breakdown'
  ])
$function$;

-- The customer may cancel their own order until the kitchen finishes it and no receipt is printed.
create or replace function public.customer_cancel_order(p_number text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  current_order public.orders%rowtype;
  has_kitchen boolean;
begin
  if auth.uid() is null then
    raise exception 'Zaloguj się, aby anulować zamówienie.' using errcode = '42501';
  end if;
  select * into current_order from public.orders
  where customer_id = auth.uid() and number::text = trim(p_number)
  order by created_at desc limit 1 for update;
  if not found then
    raise exception 'Nie znaleziono zamówienia.' using errcode = 'P0002';
  end if;
  if current_order.status = 'cancelled' then
    return 'cancelled';
  end if;
  if current_order.status not in ('new', 'preparing') then
    raise exception 'Zamówienie jest już gotowe – zadzwoń do lokalu.' using errcode = '42501';
  end if;
  if current_order.paid_at is not null or exists (
    select 1 from jsonb_array_elements(current_order.items) as entry
    where coalesce((entry->>'receipted')::int, 0) > coalesce((entry->>'refunded')::int, 0)
  ) then
    raise exception 'Zamówienie jest już rozliczone – zadzwoń do lokalu.' using errcode = '42501';
  end if;
  has_kitchen := current_order.status = 'preparing' and exists (
    select 1 from jsonb_array_elements(current_order.items) as entry
    where coalesce(entry->>'station', 'kitchen') = 'kitchen' and coalesce((entry->>'cancelled')::boolean, false) = false
      and coalesce((entry->>'packaging')::boolean, false) = false
  );
  perform set_config('app.workshop_action', 'on', true);
  update public.orders
  set status = 'cancelled', cancelled_from = current_order.status, cancelled_at = now(),
      cancel_reason = 'Anulowane przez klienta', cancelled_by = 'customer',
      cancel_ack_bar_at = null, cancel_ack_kitchen_at = case when has_kitchen then null else now() end
  where id = current_order.id;
  return 'cancelled';
end;
$function$;

revoke all on function public.customer_cancel_order(text) from public, anon;
grant execute on function public.customer_cancel_order(text) to authenticated;
