ALTER TABLE public.menu_variants ADD COLUMN IF NOT EXISTS sku text;
ALTER TABLE public.order_item_variants ADD COLUMN IF NOT EXISTS variant_sku text;

CREATE UNIQUE INDEX IF NOT EXISTS menu_variants_restaurant_sku_unique
  ON public.menu_variants (restaurant_id, lower(sku))
  WHERE sku IS NOT NULL;

UPDATE public.order_item_variants oiv
SET variant_sku = mv.sku
FROM public.menu_variants mv
WHERE oiv.menu_variant_id = mv.id
  AND oiv.restaurant_id = mv.restaurant_id
  AND oiv.variant_sku IS NULL;

CREATE OR REPLACE FUNCTION private.prevent_used_sku_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_used boolean := false;
BEGIN
  IF NEW.sku IS NOT DISTINCT FROM OLD.sku THEN RETURN NEW; END IF;

  IF TG_TABLE_NAME = 'menu_items' THEN
    SELECT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.restaurant_id = OLD.restaurant_id AND oi.menu_item_id = OLD.id) INTO v_used;
  ELSIF TG_TABLE_NAME = 'menu_variants' THEN
    SELECT EXISTS (SELECT 1 FROM public.order_item_variants oi WHERE oi.restaurant_id = OLD.restaurant_id AND oi.menu_variant_id = OLD.id) INTO v_used;
  ELSIF TG_TABLE_NAME = 'inventory_items' THEN
    SELECT EXISTS (SELECT 1 FROM public.inventory_stock_movements sm WHERE sm.restaurant_id = OLD.restaurant_id AND sm.inventory_item_id = OLD.id) INTO v_used;
  END IF;

  IF v_used THEN RAISE EXCEPTION 'SKU tidak dapat diubah karena item sudah digunakan dalam transaksi atau histori.'; END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS prevent_used_menu_item_sku_change ON public.menu_items;
CREATE TRIGGER prevent_used_menu_item_sku_change
BEFORE UPDATE OF sku ON public.menu_items
FOR EACH ROW EXECUTE FUNCTION private.prevent_used_sku_change();

DROP TRIGGER IF EXISTS prevent_used_menu_variant_sku_change ON public.menu_variants;
CREATE TRIGGER prevent_used_menu_variant_sku_change
BEFORE UPDATE OF sku ON public.menu_variants
FOR EACH ROW EXECUTE FUNCTION private.prevent_used_sku_change();

DROP TRIGGER IF EXISTS prevent_used_inventory_sku_change ON public.inventory_items;
CREATE TRIGGER prevent_used_inventory_sku_change
BEFORE UPDATE OF sku ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION private.prevent_used_sku_change();

CREATE OR REPLACE FUNCTION private.ensure_menu_sku_unique()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_duplicate boolean := false;
BEGIN
  IF NEW.sku IS NULL OR pg_catalog.btrim(NEW.sku) = '' THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'menu_items' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.menu_variants mv
      WHERE mv.restaurant_id = NEW.restaurant_id AND pg_catalog.lower(mv.sku) = pg_catalog.lower(NEW.sku)
    ) INTO v_duplicate;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.menu_items mi
      WHERE mi.restaurant_id = NEW.restaurant_id AND pg_catalog.lower(mi.sku) = pg_catalog.lower(NEW.sku)
    ) INTO v_duplicate;
  END IF;
  IF v_duplicate THEN RAISE EXCEPTION 'SKU sudah digunakan pada produk atau varian lain di restoran ini.'; END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS ensure_menu_item_sku_unique_across_catalog ON public.menu_items;
CREATE TRIGGER ensure_menu_item_sku_unique_across_catalog
BEFORE INSERT OR UPDATE OF sku ON public.menu_items
FOR EACH ROW EXECUTE FUNCTION private.ensure_menu_sku_unique();

DROP TRIGGER IF EXISTS ensure_menu_variant_sku_unique_across_catalog ON public.menu_variants;
CREATE TRIGGER ensure_menu_variant_sku_unique_across_catalog
BEFORE INSERT OR UPDATE OF sku ON public.menu_variants
FOR EACH ROW EXECUTE FUNCTION private.ensure_menu_sku_unique();

DO $migration$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef(
    'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'::regprocedure
  ) INTO v_definition;
  v_definition := replace(v_definition,
    'restaurant_id,order_item_id,menu_variant_id,variant_name,quantity,unit_price',
    'restaurant_id,order_item_id,menu_variant_id,variant_name,variant_sku,quantity,unit_price');
  v_definition := replace(v_definition,
    'p_restaurant_id,v_order_item_id,v_variant.id,v_variant.name,1,v_variant.price',
    'p_restaurant_id,v_order_item_id,v_variant.id,v_variant.name,v_variant.sku,1,v_variant.price');
  EXECUTE v_definition;
END;
$migration$;
