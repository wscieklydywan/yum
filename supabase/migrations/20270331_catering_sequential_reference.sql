-- Sequential 5-character catering reference codes (K0001, K0002, ...)
-- mirrored onto orders.catering_reference so bar, kitchen, history and receipts display
-- the exact same code with zero extra joins or client RLS changes.

BEGIN;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS catering_reference text;

CREATE SEQUENCE IF NOT EXISTS public.catering_reference_seq START WITH 6;

CREATE OR REPLACE FUNCTION public.next_catering_reference()
RETURNS text
LANGUAGE sql
VOLATILE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT 'K' || lpad(nextval('public.catering_reference_seq')::text, 4, '0');
$function$;

REVOKE ALL ON FUNCTION public.next_catering_reference() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_catering_reference() TO service_role;

COMMIT;
