-- Driver can record a split payment at the door (same shape as payment_split, amounts in grosze).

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
  is_emergency boolean := false;
  door_method text;
  door_payload text;
  door_split jsonb;
  door_cash integer;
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
      -- p_value: 'cash' | 'card' | 'transfer' | JSON split array – how the customer actually paid at the door (overrides what the bar billed),
      -- 'emergency' or 'emergency:<method>' when the bar closes a delivery for the driver.
      if actor_role not in ('admin', 'szef', 'kelner', 'kierowca') or current_order.status <> 'ready' then
        raise exception 'Zamówienie nie jest gotowe do wydania.' using errcode = '42501';
      end if;
      is_emergency := coalesce(p_value = 'emergency' or p_value like 'emergency:%', false);
      door_payload := case when p_value like 'emergency:%' then substr(p_value, 11) else p_value end;
      if door_payload like '[%' then
        -- Split bill at the door: [{"method":"cash","amount":3000},{"method":"card","amount":2000}] in grosze.
        begin
          door_split := door_payload::jsonb;
        exception when others then
          raise exception 'Nieprawidłowy podział płatności.' using errcode = '22023';
        end;
        if jsonb_typeof(door_split) <> 'array' or jsonb_array_length(door_split) not between 2 and 3
          or exists (select 1 from jsonb_array_elements(door_split) part
                     where part->>'method' not in ('cash', 'card', 'transfer')
                        or jsonb_typeof(part->'amount') <> 'number'
                        or (part->>'amount')::numeric <> floor((part->>'amount')::numeric)
                        or (part->>'amount')::numeric <= 0)
          or (select count(distinct part->>'method') from jsonb_array_elements(door_split) part) <> jsonb_array_length(door_split)
          or (select sum((part->>'amount')::int) from jsonb_array_elements(door_split) part) <> round(coalesce(current_order.total, 0) * 100)::int then
          raise exception 'Podział płatności musi się sumować do kwoty zamówienia.' using errcode = '22023';
        end if;
        select part->>'method' into door_method from jsonb_array_elements(door_split) part order by (part->>'amount')::int desc limit 1;
        select (part->>'amount')::int into door_cash from jsonb_array_elements(door_split) part where part->>'method' = 'cash';
      else
        door_method := door_payload;
        if door_method not in ('cash', 'card', 'transfer') then door_method := null; end if;
        if door_method = 'cash' then door_cash := round(coalesce(current_order.total, 0) * 100)::int; end if;
      end if;
      if current_order.type = 'Dostawa' and not is_emergency then
        if current_order.out_for_delivery_at is null then
          raise exception 'Dowóz wydaje kierowca – najpierw musi kliknąć „Jadę”.' using errcode = '42501';
        end if;
        if actor_role = 'kelner' then
          raise exception 'Dostarczenie potwierdza kierowca – użyj awaryjnego zamknięcia.' using errcode = '42501';
        end if;
      end if;
      if is_emergency and (actor_role not in ('admin', 'szef', 'kelner') or current_order.type <> 'Dostawa') then
        raise exception 'Awaryjne zamknięcie dostawy robi tylko bar.' using errcode = '42501';
      end if;
      if current_order.type = 'Dostawa' and current_order.paid_at is null and door_method is null
        and coalesce(current_order.source, '') not in ('glovo', 'pyszne') then
        raise exception 'Brak paragonu – wybierz, jak klient zapłacił.' using errcode = '22023';
      end if;
      update public.orders
      set status = 'handed_off', handed_off_at = now(), delivery_failed_at = null,
          out_for_delivery_at = coalesce(out_for_delivery_at, case when is_emergency then now() end),
          delivery_note = case when is_emergency then 'Zamknięte awaryjnie przez bar' else delivery_note end,
          payment_method = coalesce(door_method, payment_method),
          payment_split = case when door_method is not null then door_split else payment_split end,
          cash_received_grosze = case when door_method is null then cash_received_grosze else door_cash end,
          paid_at = coalesce(paid_at, case when door_method is not null then now() end)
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
