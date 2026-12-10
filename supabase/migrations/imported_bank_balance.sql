ALTER TABLE public.month_opening_balances
  ADD COLUMN IF NOT EXISTS bank_balance_cents bigint;
