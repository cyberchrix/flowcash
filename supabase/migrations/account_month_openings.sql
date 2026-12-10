-- Existing rows remain the opening balances of the default account.
ALTER TABLE public.month_opening_balances
  ADD COLUMN IF NOT EXISTS account_key text NOT NULL DEFAULT '';

ALTER TABLE public.month_opening_balances
  DROP CONSTRAINT IF EXISTS month_opening_balances_user_id_month_key;

CREATE UNIQUE INDEX IF NOT EXISTS month_opening_balances_user_month_account_idx
  ON public.month_opening_balances (user_id, month, account_key);
