ALTER TABLE public.restaurant_settings
  ADD COLUMN IF NOT EXISTS enabled_payment_methods text[] NOT NULL
    DEFAULT ARRAY['cash', 'bank_transfer', 'qris', 'debit_card', 'credit_card', 'e_wallet']::text[],
  ADD COLUMN IF NOT EXISTS cash_received_suggestions numeric[] NOT NULL
    DEFAULT ARRAY[20000, 50000, 100000]::numeric[];

ALTER TABLE public.restaurant_settings
  DROP CONSTRAINT IF EXISTS restaurant_settings_cash_payment_method_required;

ALTER TABLE public.restaurant_settings
  ADD CONSTRAINT restaurant_settings_cash_payment_method_required
  CHECK ('cash' = ANY(enabled_payment_methods));
