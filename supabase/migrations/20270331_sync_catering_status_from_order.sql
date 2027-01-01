-- Automatically mark linked catering_reservations as completed/cancelled when their bar order finishes.

BEGIN;

CREATE OR REPLACE FUNCTION public.sync_catering_status_from_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.catering_reservation_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'handed_off' AND (OLD.status IS DISTINCT FROM 'handed_off') THEN
    UPDATE public.catering_reservations
    SET status = 'completed', updated_at = now()
    WHERE id = NEW.catering_reservation_id AND status IN ('new', 'confirmed');
  ELSIF NEW.status = 'cancelled' AND (OLD.status IS DISTINCT FROM 'cancelled') THEN
    UPDATE public.catering_reservations
    SET status = 'cancelled', updated_at = now()
    WHERE id = NEW.catering_reservation_id AND status IN ('new', 'confirmed');
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_catering_status_from_order ON public.orders;
CREATE TRIGGER trg_sync_catering_status_from_order
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_catering_status_from_order();

-- Backfill any catering reservations whose linked order was already handed off or cancelled.
UPDATE public.catering_reservations c
SET status = CASE WHEN o.status = 'handed_off' THEN 'completed' ELSE 'cancelled' END,
    updated_at = now()
FROM public.orders o
WHERE o.id = c.order_id
  AND c.status IN ('new', 'confirmed')
  AND o.status IN ('handed_off', 'cancelled');

COMMIT;
