-- Deliveries can be closed without a printed receipt / payment; the bar can close a delivery in an emergency.

CREATE OR REPLACE FUNCTION public.enforce_order_handoff_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'handed_off' and new.paid_at is null and coalesce(new.source, '') not in ('glovo', 'pyszne') and new.type <> 'Dostawa' then
    raise exception 'Nie można wydać nieopłaconego zamówienia.' using errcode = '42501';
  end if;

  if old.status = 'handed_off' and new.status <> 'handed_off' then
    if exists (select 1 from public.order_documents where order_id = new.id and kind = 'receipt' and status = 'printed') then
      raise exception 'Paragon jest wydany – zamiast cofać wydanie, zrób zwrot.' using errcode = '42501';
    end if;
    if public.order_finished_in_closed_day(old.handed_off_at) then
      raise exception 'Dzień pracy został zamknięty – nie można już cofnąć wydania.' using errcode = '42501';
    end if;
  end if;

  if old.status = 'cancelled' and new.status <> 'cancelled' and public.order_finished_in_closed_day(old.cancelled_at) then
    raise exception 'Dzień pracy został zamknięty – nie można już przywrócić zamówienia.' using errcode = '42501';
  end if;

  return new;
end;
$function$;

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
      if current_order.delivery_failed_at is not null then
        raise exception 'Klient nie odebrał – bar musi zdecydować, czy wysłać ponownie.' using errcode = '42501';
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

    when 'report_no_pickup' then
      if actor_role not in ('admin', 'szef', 'kelner', 'kierowca') or current_order.status <> 'ready' or current_order.out_for_delivery_at is null then
        raise exception 'To zamówienie nie jest w trasie.' using errcode = '42501';
      end if;
      update public.orders
      set out_for_delivery_at = null, driver_id = null, delivery_failed_at = now(),
          delivery_note = left(coalesce(nullif(trim(p_value), ''), 'Klient nie odebrał'), 200)
      where id = p_order_id;

    when 'resolve_no_pickup' then
      if actor_role not in ('admin', 'szef', 'kelner') or current_order.status <> 'ready' or current_order.delivery_failed_at is null then
        raise exception 'To zamówienie nie czeka na decyzję baru.' using errcode = '42501';
      end if;
      update public.orders set delivery_failed_at = null where id = p_order_id;

    when 'hand_off' then
      -- p_value = 'emergency': the bar closes a delivery itself (driver's phone died, app offline, etc.).
      if actor_role not in ('admin', 'szef', 'kelner', 'kierowca') or current_order.status <> 'ready' then
        raise exception 'Zamówienie nie jest gotowe do wydania.' using errcode = '42501';
      end if;
      if current_order.type = 'Dostawa' and p_value is distinct from 'emergency' then
        if current_order.out_for_delivery_at is null then
          raise exception 'Dowóz wydaje kierowca – najpierw musi kliknąć „Jadę”.' using errcode = '42501';
        end if;
        if actor_role = 'kelner' then
          raise exception 'Dostarczenie potwierdza kierowca – użyj awaryjnego zamknięcia.' using errcode = '42501';
        end if;
      end if;
      if p_value = 'emergency' and (actor_role not in ('admin', 'szef', 'kelner') or current_order.type <> 'Dostawa') then
        raise exception 'Awaryjne zamknięcie dostawy robi tylko bar.' using errcode = '42501';
      end if;
      update public.orders
      set status = 'handed_off', handed_off_at = now(), delivery_failed_at = null,
          out_for_delivery_at = coalesce(out_for_delivery_at, case when p_value = 'emergency' then now() end),
          delivery_note = case when p_value = 'emergency' then 'Zamknięte awaryjnie przez bar' else delivery_note end
      where id = p_order_id;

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
          cancelled_by = 'staff', cancel_ack_bar_at = now(), cancel_ack_kitchen_at = now(), delivery_failed_at = null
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
