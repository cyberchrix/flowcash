ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS recurrence_months smallint NOT NULL DEFAULT 1
    CHECK (recurrence_months IN (1, 2, 3, 4, 6, 12)),
  ADD COLUMN IF NOT EXISTS recurrence_anchor_month date;
