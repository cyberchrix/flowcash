ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS imported_debit_key text;

CREATE UNIQUE INDEX IF NOT EXISTS expenses_user_imported_debit_key_idx
  ON public.expenses (user_id, imported_debit_key);
