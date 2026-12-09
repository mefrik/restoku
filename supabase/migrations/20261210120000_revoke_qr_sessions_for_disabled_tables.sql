CREATE OR REPLACE FUNCTION public.revoke_disabled_table_qr_sessions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF (OLD.qr_enabled AND NOT NEW.qr_enabled)
     OR (OLD.is_active AND NOT NEW.is_active) THEN
    UPDATE public.qr_ordering_sessions
    SET status = 'revoked', revoked_at = pg_catalog.now()
    WHERE table_id = NEW.id
      AND restaurant_id = NEW.restaurant_id
      AND status = 'active';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS revoke_disabled_table_qr_sessions
  ON public.restaurant_tables;

CREATE TRIGGER revoke_disabled_table_qr_sessions
AFTER UPDATE OF qr_enabled, is_active ON public.restaurant_tables
FOR EACH ROW
WHEN ((OLD.qr_enabled AND NOT NEW.qr_enabled)
   OR (OLD.is_active AND NOT NEW.is_active))
EXECUTE FUNCTION public.revoke_disabled_table_qr_sessions();

UPDATE public.qr_ordering_sessions q
SET status = 'revoked', revoked_at = pg_catalog.now()
FROM public.restaurant_tables t
WHERE q.table_id = t.id
  AND q.restaurant_id = t.restaurant_id
  AND q.status = 'active'
  AND (NOT t.qr_enabled OR NOT t.is_active);
