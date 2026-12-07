ALTER TABLE public.restaurant_settings
  ADD COLUMN IF NOT EXISTS receipt_image_url text,
  ADD COLUMN IF NOT EXISTS rounding_increment integer NOT NULL DEFAULT 1;

ALTER TABLE public.restaurant_settings
  DROP CONSTRAINT IF EXISTS restaurant_settings_rounding_increment_valid;
ALTER TABLE public.restaurant_settings
  ADD CONSTRAINT restaurant_settings_rounding_increment_valid
  CHECK (rounding_increment > 0);

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef(
    'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'::regprocedure
  ) INTO v_definition;

  v_updated := replace(v_definition, $old$
   ELSIF EXISTS (
     SELECT 1 FROM public.menu_variants mv
     WHERE mv.menu_item_id=v_menu.id AND mv.restaurant_id=p_restaurant_id AND mv.is_active=true
   ) THEN
     RAISE EXCEPTION 'A variant must be selected for menu item %',v_menu.name;
   END IF;
$old$, $new$
   END IF;
$new$);

  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not locate the variant-required validation in create_order';
  END IF;

  v_definition := replace(v_updated, ' UPDATE public.orders', $rounding$
 v_total := pg_catalog.round(
   v_total / GREATEST(COALESCE((
     SELECT s.rounding_increment FROM public.restaurant_settings s
     WHERE s.restaurant_id=p_restaurant_id
   ),1),1)
 ) * GREATEST(COALESCE((
   SELECT s.rounding_increment FROM public.restaurant_settings s
   WHERE s.restaurant_id=p_restaurant_id
 ),1),1);

 UPDATE public.orders$rounding$);

  IF v_definition = v_updated THEN
    RAISE EXCEPTION 'Could not locate the order total update in create_order';
  END IF;

  EXECUTE v_definition;
END
$migration$;