ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS category_view TEXT NOT NULL DEFAULT 'bars'
    CHECK (category_view IN ('bars', 'rings'));
