INSERT INTO public.permissions (code, name, description, module, is_owner_only)
VALUES (
  'operations.mode.update',
  'Update operational mode',
  'Change the restaurant between conventional and modern operating modes.',
  'settings',
  false
)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    module = EXCLUDED.module,
    is_owner_only = false;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles AS r
JOIN public.permissions AS p ON p.code = 'operations.mode.update'
WHERE lower(btrim(r.name)) = 'manager'
  AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions AS rp
    WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );

CREATE OR REPLACE FUNCTION private.grant_operational_mode_to_manager_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF lower(btrim(NEW.name)) = 'manager' THEN
    INSERT INTO public.role_permissions (role_id, permission_id)
    SELECT NEW.id, p.id
    FROM public.permissions AS p
    WHERE p.code = 'operations.mode.update'
      AND NOT EXISTS (
        SELECT 1 FROM public.role_permissions AS rp
        WHERE rp.role_id = NEW.id AND rp.permission_id = p.id
      );
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.grant_operational_mode_to_manager_role() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS grant_operational_mode_to_manager_role ON public.roles;
CREATE TRIGGER grant_operational_mode_to_manager_role
AFTER INSERT ON public.roles
FOR EACH ROW
EXECUTE FUNCTION private.grant_operational_mode_to_manager_role();

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef('public.get_restaurant_operational_mode(uuid)'::regprocedure)
  INTO v_definition;
  v_updated := replace(
    v_definition,
    $old$private.has_restaurant_permission(p_restaurant_id, 'settings.view')$old$,
    $new$private.has_restaurant_permission(p_restaurant_id, 'operations.mode.update')
    OR private.has_restaurant_permission(p_restaurant_id, 'settings.view')$new$
  );
  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not add operational-mode permission to reader';
  END IF;
  EXECUTE v_updated;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.update_restaurant_operational_mode(
  p_restaurant_id uuid,
  p_operational_mode text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_operational_mode NOT IN ('modern', 'conventional') THEN
    RAISE EXCEPTION 'Invalid operational mode';
  END IF;
  IF NOT (
    private.has_restaurant_permission(p_restaurant_id, 'settings.update')
    OR private.has_restaurant_permission(p_restaurant_id, 'operations.mode.update')
  ) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  UPDATE public.restaurant_settings
  SET operational_mode = p_operational_mode,
      updated_at = now()
  WHERE restaurant_id = p_restaurant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Restaurant settings are not configured';
  END IF;
  RETURN p_operational_mode;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_restaurant_operational_mode(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_restaurant_operational_mode(uuid, text) TO authenticated;
