-- Configurable cancellation reasons for invoice-safe order cancellation.
CREATE TABLE IF NOT EXISTS public.restaurant_cancellation_reasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT restaurant_cancellation_reasons_name_valid CHECK (length(btrim(name)) BETWEEN 2 AND 100),
  CONSTRAINT restaurant_cancellation_reasons_unique_name UNIQUE (restaurant_id, name),
  CONSTRAINT restaurant_cancellation_reasons_unique_id_restaurant UNIQUE (id, restaurant_id)
);

CREATE INDEX IF NOT EXISTS idx_cancellation_reasons_restaurant_active
  ON public.restaurant_cancellation_reasons (restaurant_id, is_active, sort_order);

ALTER TABLE public.restaurant_cancellation_reasons ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.restaurant_cancellation_reasons TO authenticated;

DROP POLICY IF EXISTS "Users can view cancellation reasons" ON public.restaurant_cancellation_reasons;
CREATE POLICY "Users can view cancellation reasons"
  ON public.restaurant_cancellation_reasons FOR SELECT TO authenticated
  USING (
    private.has_restaurant_permission(restaurant_id, 'order.view')
    OR private.has_restaurant_permission(restaurant_id, 'settings.view')
  );

DROP POLICY IF EXISTS "Owners can manage cancellation reasons" ON public.restaurant_cancellation_reasons;
CREATE POLICY "Owners can manage cancellation reasons"
  ON public.restaurant_cancellation_reasons FOR ALL TO authenticated
  USING (private.has_restaurant_permission(restaurant_id, 'settings.update'))
  WITH CHECK (private.has_restaurant_permission(restaurant_id, 'settings.update'));

INSERT INTO public.restaurant_cancellation_reasons (restaurant_id, name, sort_order)
SELECT r.id, reasons.name, reasons.sort_order
FROM public.restaurants r
CROSS JOIN (VALUES
  ('Pelanggan membatalkan pesanan', 1),
  ('Pesanan dibuat ganda', 2),
  ('Kesalahan input pesanan', 3),
  ('Menu atau bahan tidak tersedia', 4),
  ('Kesalahan pembayaran', 5),
  ('Lainnya', 6)
) AS reasons(name, sort_order)
ON CONFLICT (restaurant_id, name) DO NOTHING;

-- Existing cancellation permissions are granted to Managers and can also be
-- assigned to individual team roles or members. Paid orders keep their invoice
-- and payment history when cancelled; no rows are deleted.
CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_reason text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_reason IS NULL OR pg_catalog.btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Cancellation reason is required';
  END IF;

  SELECT o.* INTO v_order
  FROM public.orders o
  WHERE o.id = p_order_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  IF NOT private.has_restaurant_permission(v_order.restaurant_id, 'order.cancel') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF v_order.order_status IN ('completed'::public.order_status, 'cancelled'::public.order_status) THEN
    RAISE EXCEPTION 'Completed or cancelled orders cannot be cancelled';
  END IF;

  SELECT cr.name INTO v_reason
  FROM public.restaurant_cancellation_reasons cr
  WHERE cr.restaurant_id = v_order.restaurant_id
    AND cr.is_active
    AND pg_catalog.lower(cr.name) = pg_catalog.lower(pg_catalog.btrim(p_reason))
  LIMIT 1;
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Select an active cancellation reason';
  END IF;

  UPDATE public.order_payments
  SET payment_status = 'cancelled', updated_at = pg_catalog.now()
  WHERE order_id = v_order.id
    AND restaurant_id = v_order.restaurant_id
    AND payment_status = 'pending';

  UPDATE public.orders
  SET order_status = 'cancelled',
      cancelled_by = auth.uid(),
      cancelled_at = pg_catalog.now(),
      cancellation_reason = v_reason,
      updated_at = pg_catalog.now()
  WHERE id = v_order.id AND restaurant_id = v_order.restaurant_id;

  RETURN v_order.id;
END;
$function$;

DO $publication$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'order_payments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.order_payments;
  END IF;
END;
$publication$;
