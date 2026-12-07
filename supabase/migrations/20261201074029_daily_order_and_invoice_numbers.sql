ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS invoice_number text,
  ADD COLUMN IF NOT EXISTS invoice_issued_at timestamptz,
  ADD COLUMN IF NOT EXISTS invoice_business_date date;

CREATE UNIQUE INDEX IF NOT EXISTS orders_restaurant_invoice_number_uidx
  ON public.orders (restaurant_id, invoice_number)
  WHERE invoice_number IS NOT NULL;

CREATE OR REPLACE FUNCTION private.assign_daily_order_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_timezone text;
  v_local_now timestamp without time zone;
  v_business_date date;
  v_user_name text;
  v_user_code text;
  v_daily_count bigint;
BEGIN
  SELECT COALESCE(NULLIF(rs.timezone, ''), 'Asia/Jakarta')
  INTO v_timezone
  FROM public.restaurant_settings rs
  WHERE rs.restaurant_id = NEW.restaurant_id;
  v_timezone := COALESCE(v_timezone, 'Asia/Jakarta');

  v_local_now := pg_catalog.now() AT TIME ZONE v_timezone;
  v_business_date := COALESCE(NEW.business_date, v_local_now::date);
  NEW.business_date := v_business_date;

  IF NEW.created_by IS NULL THEN
    v_user_name := 'SYSTEM';
    v_user_code := 'SYSTEM';
  ELSE
    SELECT p.full_name INTO v_user_name
    FROM public.profiles p
    WHERE p.id = NEW.created_by;

    v_user_code := COALESCE(
      NULLIF(pg_catalog.left(pg_catalog.upper(pg_catalog.regexp_replace(COALESCE(v_user_name, ''), '[^[:alnum:]]', '', 'g')), 12), ''),
      'USER'
    ) || '-' || pg_catalog.upper(pg_catalog.left(pg_catalog.replace(NEW.created_by::text, '-', ''), 4));
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(NEW.restaurant_id::text || ':' || COALESCE(NEW.created_by::text, 'SYSTEM') || ':' || v_business_date::text, 741928)
  );

  SELECT pg_catalog.count(*) + 1
  INTO v_daily_count
  FROM public.orders o
  WHERE o.restaurant_id = NEW.restaurant_id
    AND o.business_date = v_business_date
    AND o.created_by IS NOT DISTINCT FROM NEW.created_by;

  NEW.order_number := 'ORD-' || pg_catalog.to_char(v_local_now, 'YYYYMMDDHH24MISS')
    || '-' || v_user_code || '-' || pg_catalog.lpad(v_daily_count::text, 3, '0');
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_assign_daily_order_number ON public.orders;
CREATE TRIGGER trg_assign_daily_order_number
  BEFORE INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION private.assign_daily_order_number();

CREATE OR REPLACE FUNCTION private.issue_invoice_when_order_is_fully_paid()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_timezone text;
  v_local_now timestamp without time zone;
  v_invoice_date date;
  v_paid_total numeric(14,2);
  v_user_code text;
  v_daily_count bigint;
BEGIN
  IF NEW.payment_status IS DISTINCT FROM 'completed'::public.payment_status
     OR OLD.payment_status IS NOT DISTINCT FROM NEW.payment_status THEN
    RETURN NEW;
  END IF;

  SELECT o.* INTO v_order
  FROM public.orders o
  WHERE o.id = NEW.order_id
    AND o.restaurant_id = NEW.restaurant_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.invoice_number IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(op.amount), 0)::numeric(14,2)
  INTO v_paid_total
  FROM public.order_payments op
  WHERE op.order_id = v_order.id
    AND op.restaurant_id = v_order.restaurant_id
    AND op.payment_status = 'completed';

  IF v_paid_total < v_order.total_amount THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(rs.timezone, ''), 'Asia/Jakarta')
  INTO v_timezone
  FROM public.restaurant_settings rs
  WHERE rs.restaurant_id = v_order.restaurant_id;
  v_timezone := COALESCE(v_timezone, 'Asia/Jakarta');
  v_local_now := pg_catalog.now() AT TIME ZONE v_timezone;
  v_invoice_date := v_local_now::date;
  v_user_code := COALESCE(pg_catalog.upper(pg_catalog.left(pg_catalog.replace(v_order.created_by::text, '-', ''), 8)), 'SYSTEM');

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_order.restaurant_id::text || ':' || COALESCE(v_order.created_by::text, 'SYSTEM') || ':' || v_invoice_date::text || ':invoice', 741929)
  );

  SELECT pg_catalog.count(*) + 1
  INTO v_daily_count
  FROM public.orders o
  WHERE o.restaurant_id = v_order.restaurant_id
    AND o.created_by IS NOT DISTINCT FROM v_order.created_by
    AND o.invoice_business_date = v_invoice_date
    AND o.invoice_number IS NOT NULL;

  UPDATE public.orders
  SET invoice_number = 'INV-' || pg_catalog.to_char(v_local_now, 'YYYYMMDDHH24MISS')
        || '-' || v_user_code || '-' || pg_catalog.lpad(v_daily_count::text, 3, '0'),
      invoice_issued_at = pg_catalog.now(),
      invoice_business_date = v_invoice_date
  WHERE id = v_order.id
    AND restaurant_id = v_order.restaurant_id
    AND invoice_number IS NULL;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_issue_invoice_when_fully_paid ON public.order_payments;
CREATE TRIGGER trg_issue_invoice_when_fully_paid
  AFTER UPDATE OF payment_status ON public.order_payments
  FOR EACH ROW
  WHEN (NEW.payment_status = 'completed' AND OLD.payment_status IS DISTINCT FROM NEW.payment_status)
  EXECUTE FUNCTION private.issue_invoice_when_order_is_fully_paid();
