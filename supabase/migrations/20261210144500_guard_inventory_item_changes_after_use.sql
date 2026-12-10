-- Prevent deleting inventory records that are referenced by recipes, purchases,
-- stock history, or order snapshots. Empty opening records remain editable.
CREATE OR REPLACE FUNCTION private.guard_inventory_item_change_before_use()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_used boolean := false;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.name IS NOT DISTINCT FROM OLD.name
     AND NEW.item_type IS NOT DISTINCT FROM OLD.item_type
     AND NEW.stock_unit_id IS NOT DISTINCT FROM OLD.stock_unit_id
     AND NEW.sku IS NOT DISTINCT FROM OLD.sku
     AND NEW.minimum_stock IS NOT DISTINCT FROM OLD.minimum_stock THEN
    RETURN NEW;
  END IF;

  SELECT
    EXISTS (SELECT 1 FROM public.menu_recipe_components x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.menu_variant_recipe_components x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.menu_addon_recipe_components x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.menu_item_packaging_components x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.menu_category_packaging_components x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.inventory_purchase_items x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.inventory_stock_movements x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.inventory_stock_adjustments x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.inventory_stocktake_items x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.order_item_recipe_components x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id) OR
    EXISTS (SELECT 1 FROM public.order_item_packaging x WHERE x.restaurant_id = OLD.restaurant_id AND x.inventory_item_id = OLD.id)
  INTO v_used;

  IF v_used THEN
    RAISE EXCEPTION 'Stok sudah digunakan dan tidak dapat diedit atau dihapus. Nonaktifkan stok atau buat stok baru.';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.guard_inventory_item_change_before_use() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_inventory_item_before_use_update ON public.inventory_items;
CREATE TRIGGER guard_inventory_item_before_use_update
BEFORE UPDATE OF name, item_type, stock_unit_id, sku, minimum_stock ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION private.guard_inventory_item_change_before_use();

DROP TRIGGER IF EXISTS guard_inventory_item_before_use_delete ON public.inventory_items;
CREATE TRIGGER guard_inventory_item_before_use_delete
BEFORE DELETE ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION private.guard_inventory_item_change_before_use();
