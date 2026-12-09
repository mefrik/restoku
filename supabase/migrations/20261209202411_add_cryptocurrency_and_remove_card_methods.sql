ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'cryptocurrency';

ALTER TABLE public.restaurant_settings
  ALTER COLUMN enabled_payment_methods SET DEFAULT
    ARRAY['cash', 'bank_transfer', 'qris', 'e_wallet', 'cryptocurrency']::text[];

UPDATE public.restaurant_settings
SET enabled_payment_methods = ARRAY(
  SELECT DISTINCT method
  FROM unnest(
    array_remove(array_remove(enabled_payment_methods, 'debit_card'), 'credit_card')
      || ARRAY['cryptocurrency']::text[]
  ) AS method
  ORDER BY method
);
