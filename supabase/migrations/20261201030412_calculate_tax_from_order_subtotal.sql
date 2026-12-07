UPDATE public.restaurant_tax_rates SET is_inclusive=false WHERE is_inclusive=true;

DO $migration$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef(
    'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'::regprocedure
  ) INTO v_definition;

  v_updated := replace(v_definition, $old$
 IF v_tax_rate>0 THEN
   IF v_tax_inclusive THEN
     v_tax_amount := v_tax_base-(v_tax_base/(1+v_tax_rate/100));
   ELSE
     v_tax_amount := v_tax_base*v_tax_rate/100;
   END IF;
 END IF;
$old$, $new$
 IF v_tax_rate>0 THEN
   v_tax_amount := v_tax_base*v_tax_rate/100;
 END IF;
$new$);

  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not locate tax calculation in create_order';
  END IF;

  v_definition := replace(v_updated, $old$
 IF v_tax_inclusive THEN
   v_total := v_tax_base+v_service_charge;
 ELSE
   v_total := v_tax_base+v_tax_amount+v_service_charge;
 END IF;
$old$, $new$
 v_total := v_tax_base+v_tax_amount+v_service_charge;
$new$);

  IF v_definition = v_updated THEN
    RAISE EXCEPTION 'Could not locate total calculation in create_order';
  END IF;

  EXECUTE v_definition;
END
$migration$;