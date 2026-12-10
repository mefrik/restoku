-- Apply base-table RLS when kitchen data is read through the API view.
ALTER VIEW public.v_kitchen_display SET (security_invoker = true);

REVOKE ALL ON public.v_kitchen_display FROM anon;
GRANT SELECT ON public.v_kitchen_display TO authenticated;

-- Trigger functions are invoked by their trigger; they are not public RPC endpoints.
REVOKE ALL ON FUNCTION public.revoke_disabled_table_qr_sessions()
  FROM PUBLIC, anon, authenticated;
