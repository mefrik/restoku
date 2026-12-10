CREATE OR REPLACE FUNCTION public.get_restaurant_overview_metrics(
  p_restaurant_id uuid,
  p_from date,
  p_to date,
  p_previous_from date,
  p_previous_to date,
  p_include_stock boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_timezone text := 'Asia/Jakarta';
  v_current jsonb;
  v_previous jsonb;
  v_daily jsonb;
  v_top_products jsonb;
  v_profit jsonb;
  v_operations jsonb;
  v_stock jsonb := NULL;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_restaurant_permission(p_restaurant_id, 'report.view') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to OR p_previous_from IS NULL OR p_previous_to IS NULL OR p_previous_from > p_previous_to THEN
    RAISE EXCEPTION 'Invalid reporting period';
  END IF;

  SELECT COALESCE(NULLIF(s.timezone, ''), 'Asia/Jakarta') INTO v_timezone
  FROM public.restaurant_settings s WHERE s.restaurant_id = p_restaurant_id;

  SELECT jsonb_build_object(
    'sales', COALESCE(SUM(d.gross_sales - d.discounts), 0),
    'orders', COALESCE(SUM(d.completed_orders), 0),
    'taxes', COALESCE(SUM(d.taxes), 0),
    'discounts', COALESCE(SUM(d.discounts), 0),
    'service_charges', COALESCE(SUM(d.service_charges), 0),
    'collected', COALESCE(SUM(d.collected_payments), 0),
    'refunds', COALESCE(SUM(d.refunds), 0),
    'avg_ticket', CASE WHEN COALESCE(SUM(d.completed_orders), 0) > 0 THEN SUM(d.gross_sales - d.discounts) / SUM(d.completed_orders) ELSE 0 END,
    'cancelled', (SELECT COUNT(*) FROM public.orders o WHERE o.restaurant_id = p_restaurant_id AND o.order_status = 'cancelled' AND COALESCE(o.business_date, (o.created_at AT TIME ZONE v_timezone)::date) BETWEEN p_from AND p_to)
  ) INTO v_current
  FROM public.v_daily_sales d
  WHERE d.restaurant_id = p_restaurant_id AND d.sales_date BETWEEN p_from AND p_to;

  SELECT jsonb_build_object(
    'sales', COALESCE(SUM(d.gross_sales - d.discounts), 0),
    'orders', COALESCE(SUM(d.completed_orders), 0),
    'taxes', COALESCE(SUM(d.taxes), 0),
    'discounts', COALESCE(SUM(d.discounts), 0),
    'service_charges', COALESCE(SUM(d.service_charges), 0),
    'collected', COALESCE(SUM(d.collected_payments), 0),
    'refunds', COALESCE(SUM(d.refunds), 0),
    'avg_ticket', CASE WHEN COALESCE(SUM(d.completed_orders), 0) > 0 THEN SUM(d.gross_sales - d.discounts) / SUM(d.completed_orders) ELSE 0 END,
    'cancelled', (SELECT COUNT(*) FROM public.orders o WHERE o.restaurant_id = p_restaurant_id AND o.order_status = 'cancelled' AND COALESCE(o.business_date, (o.created_at AT TIME ZONE v_timezone)::date) BETWEEN p_previous_from AND p_previous_to)
  ) INTO v_previous
  FROM public.v_daily_sales d
  WHERE d.restaurant_id = p_restaurant_id AND d.sales_date BETWEEN p_previous_from AND p_previous_to;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'date', d.sales_date,
    'sales', (d.gross_sales - d.discounts),
    'orders', d.completed_orders
  ) ORDER BY d.sales_date), '[]'::jsonb) INTO v_daily
  FROM public.v_daily_sales d
  WHERE d.restaurant_id = p_restaurant_id AND d.sales_date BETWEEN p_from AND p_to;

  WITH line_revenue AS (
    SELECT oi.id AS order_item_id, oi.order_id, oi.restaurant_id,
      COALESCE(oi.menu_item_id, oi.id) AS product_key,
      oi.menu_item_name AS name, oi.menu_item_sku AS sku,
      oi.quantity,
      ((oi.unit_price
        + COALESCE((SELECT SUM(a.quantity * a.unit_price) FROM public.order_item_addons a WHERE a.order_item_id = oi.id AND a.restaurant_id = oi.restaurant_id), 0)
        + COALESCE((SELECT SUM(p.quantity * p.unit_price) FROM public.order_item_packaging p WHERE p.order_item_id = oi.id AND p.restaurant_id = oi.restaurant_id), 0)
      ) * oi.quantity) AS line_gross,
      COALESCE((SELECT SUM(rc.total_cost) FROM public.order_item_recipe_components rc WHERE rc.order_item_id = oi.id AND rc.restaurant_id = oi.restaurant_id), 0) * oi.quantity
        + COALESCE((SELECT SUM(p.quantity * p.unit_cost) FROM public.order_item_packaging p WHERE p.order_item_id = oi.id AND p.restaurant_id = oi.restaurant_id), 0) * oi.quantity AS line_cost,
      EXISTS(SELECT 1 FROM public.order_item_recipe_components rc WHERE rc.order_item_id = oi.id AND rc.restaurant_id = oi.restaurant_id)
        OR EXISTS(SELECT 1 FROM public.order_item_packaging p WHERE p.order_item_id = oi.id AND p.restaurant_id = oi.restaurant_id) AS has_cost_snapshot
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id AND o.restaurant_id = oi.restaurant_id
    WHERE oi.restaurant_id = p_restaurant_id AND o.order_status = 'completed'
      AND COALESCE(o.business_date, (o.created_at AT TIME ZONE v_timezone)::date) BETWEEN p_from AND p_to
  ), allocated AS (
    SELECT lr.*,
      lr.line_gross - CASE WHEN totals.order_gross > 0 THEN o.discount_amount * lr.line_gross / totals.order_gross ELSE 0 END AS line_net
    FROM line_revenue lr
    JOIN public.orders o ON o.id = lr.order_id AND o.restaurant_id = lr.restaurant_id
    JOIN (SELECT order_id, restaurant_id, SUM(line_gross) AS order_gross FROM line_revenue GROUP BY order_id, restaurant_id) totals
      ON totals.order_id = lr.order_id AND totals.restaurant_id = lr.restaurant_id
  ), products AS (
    SELECT
      a.product_key, a.name, a.sku,
      SUM(a.quantity) AS quantity,
      COUNT(DISTINCT a.order_id) AS orders,
      SUM(a.line_net) AS sales,
      SUM(a.line_net) FILTER (WHERE a.has_cost_snapshot) AS costed_sales,
      SUM(a.line_net - a.line_cost) FILTER (WHERE a.has_cost_snapshot) AS gross_profit,
      CASE WHEN SUM(a.quantity) > 0 THEN 100.0 * SUM(a.quantity) FILTER (WHERE a.has_cost_snapshot) / SUM(a.quantity) ELSE 0 END AS cost_coverage
    FROM allocated a
    GROUP BY a.product_key, a.name, a.sku
  )
  SELECT
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'name', ranked.name, 'sku', ranked.sku, 'quantity', ranked.quantity,
      'orders', ranked.orders, 'sales', ranked.sales, 'costed_sales', ranked.costed_sales,
      'gross_profit', ranked.gross_profit, 'cost_coverage', ranked.cost_coverage
    ) ORDER BY ranked.sales DESC) FROM (SELECT * FROM products ORDER BY sales DESC LIMIT 20) ranked), '[]'::jsonb),
    jsonb_build_object(
      'sales', COALESCE(SUM(sales), 0),
      'costed_sales', COALESCE(SUM(costed_sales), 0),
      'gross_profit', COALESCE(SUM(gross_profit), 0),
      'cost_coverage', CASE WHEN COALESCE(SUM(sales), 0) > 0 THEN 100.0 * SUM(costed_sales) / SUM(sales) ELSE 0 END
    )
  INTO v_top_products, v_profit FROM products;

  SELECT jsonb_build_object(
    'active_by_status', COALESCE((SELECT jsonb_object_agg(s.order_status, s.total) FROM (
      SELECT o.order_status::text AS order_status, COUNT(*) AS total FROM public.orders o
      WHERE o.restaurant_id = p_restaurant_id AND o.order_status IN ('pending','confirmed','preparing','ready') GROUP BY o.order_status
    ) s), '{}'::jsonb),
    'active_orders', (SELECT COUNT(*) FROM public.orders o WHERE o.restaurant_id = p_restaurant_id AND o.order_status IN ('pending','confirmed','preparing','ready')),
    'active_over_30_minutes', (SELECT COUNT(*) FROM public.orders o WHERE o.restaurant_id = p_restaurant_id AND o.order_status IN ('pending','confirmed','preparing','ready') AND o.created_at < pg_catalog.now() - interval '30 minutes'),
    'average_completion_minutes', (SELECT AVG(EXTRACT(epoch FROM (o.completed_at - o.created_at)) / 60) FROM public.orders o WHERE o.restaurant_id = p_restaurant_id AND o.order_status = 'completed' AND COALESCE(o.business_date, (o.created_at AT TIME ZONE v_timezone)::date) BETWEEN p_from AND p_to AND o.completed_at IS NOT NULL AND o.completed_at >= o.created_at),
    'average_prep_minutes', (SELECT AVG(EXTRACT(epoch FROM (r.ready_at - r.started_at)) / 60) FROM (
      SELECT st.order_item_id, st.created_at AS started_at,
        (SELECT MIN(rd.created_at) FROM public.order_kitchen_events rd WHERE rd.restaurant_id = st.restaurant_id AND rd.order_item_id = st.order_item_id AND rd.event_type = 'ready' AND rd.created_at > st.created_at) AS ready_at
      FROM public.order_kitchen_events st JOIN public.orders o ON o.id = st.order_id AND o.restaurant_id = st.restaurant_id
      WHERE st.restaurant_id = p_restaurant_id AND st.event_type = 'started' AND o.order_status = 'completed' AND COALESCE(o.business_date, (o.created_at AT TIME ZONE v_timezone)::date) BETWEEN p_from AND p_to
    ) r WHERE r.ready_at IS NOT NULL AND r.ready_at - r.started_at <= interval '6 hours'),
    'peak_hour', (SELECT EXTRACT(hour FROM (o.created_at AT TIME ZONE v_timezone))::int FROM public.orders o WHERE o.restaurant_id = p_restaurant_id AND o.order_status = 'completed' AND COALESCE(o.business_date, (o.created_at AT TIME ZONE v_timezone)::date) BETWEEN p_from AND p_to GROUP BY 1 ORDER BY COUNT(*) DESC, 1 LIMIT 1),
    'service_mix', COALESCE((SELECT jsonb_object_agg(s.service_type, s.total) FROM (
      SELECT o.service_type::text AS service_type, COUNT(*) AS total FROM public.orders o WHERE o.restaurant_id = p_restaurant_id AND o.order_status = 'completed' AND COALESCE(o.business_date, (o.created_at AT TIME ZONE v_timezone)::date) BETWEEN p_from AND p_to GROUP BY o.service_type
    ) s), '{}'::jsonb)
  ) INTO v_operations;

  IF p_include_stock AND (private.has_restaurant_permission(p_restaurant_id, 'inventory.view') OR private.has_restaurant_permission(p_restaurant_id, 'inventory.stock.view')) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'name', stock.name,
      'quantity', stock.quantity,
      'minimum', stock.minimum,
      'days_on_hand', stock.days_on_hand,
      'suggested_reorder', stock.suggested_reorder,
      'estimated_reorder_cost', stock.estimated_reorder_cost
    ) ORDER BY COALESCE(stock.days_on_hand, 999999), stock.quantity - stock.minimum), '[]'::jsonb) INTO v_stock
    FROM (
      SELECT ii.id, ii.name,
        COALESCE(sb.quantity_on_hand, 0) AS quantity,
        ii.minimum_stock AS minimum,
        CASE WHEN COALESCE(sale.avg_daily_use, 0) > 0 THEN COALESCE(sb.quantity_on_hand, 0) / sale.avg_daily_use END AS days_on_hand,
        GREATEST(COALESCE(ii.reorder_quantity, ii.minimum_stock) - COALESCE(sb.quantity_on_hand, 0), 0) AS suggested_reorder,
        GREATEST(COALESCE(ii.reorder_quantity, ii.minimum_stock) - COALESCE(sb.quantity_on_hand, 0), 0) * COALESCE(sb.average_unit_cost, 0) AS estimated_reorder_cost
      FROM public.inventory_items ii
      LEFT JOIN public.inventory_stock_balances sb ON sb.restaurant_id = ii.restaurant_id AND sb.inventory_item_id = ii.id
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(ABS(sm.quantity_change)) / 30.0, 0) AS avg_daily_use
        FROM public.inventory_stock_movements sm
        WHERE sm.restaurant_id = ii.restaurant_id AND sm.inventory_item_id = ii.id AND sm.movement_type = 'sale' AND sm.quantity_change < 0 AND sm.created_at >= pg_catalog.now() - interval '30 days'
      ) sale ON true
      WHERE ii.restaurant_id = p_restaurant_id AND ii.is_active AND ii.is_stock_tracked
    ) stock
    WHERE stock.quantity <= stock.minimum OR stock.days_on_hand <= 14;
  END IF;

  RETURN jsonb_build_object(
    'current', v_current,
    'previous', v_previous,
    'daily', v_daily,
    'top_products', v_top_products,
    'profit', v_profit,
    'operations', v_operations,
    'low_stock', v_stock
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_restaurant_overview_metrics(uuid,date,date,date,date,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_restaurant_overview_metrics(uuid,date,date,date,date,boolean) TO authenticated;
