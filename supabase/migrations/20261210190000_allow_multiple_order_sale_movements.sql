-- An order can receive additional items in multiple rounds. Each round needs
-- its own stock movement so the AFTER INSERT trigger applies that round's
-- consumption exactly once. RPC idempotency keys prevent duplicate requests.
DROP INDEX IF EXISTS public.inventory_stock_movements_unique_order_sale_item;
