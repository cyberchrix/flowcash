CREATE OR REPLACE FUNCTION public.reset_category_catalog(expected_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  current_user_id uuid := auth.uid();
BEGIN
  IF current_user_id IS NULL OR current_user_id IS DISTINCT FROM expected_user_id THEN
    RAISE EXCEPTION 'Account mismatch' USING ERRCODE = '42501';
  END IF;

  UPDATE public.transactions
  SET category_id = NULL, needs_review = (kind <> 'transfer')
  WHERE user_id = current_user_id
    AND (category_id IS NOT NULL OR needs_review IS DISTINCT FROM (kind <> 'transfer'));

  DELETE FROM public.categorization_rules WHERE user_id = current_user_id;

  -- Category ceilings cascade. Fixed bills keep their amounts and dates.
  DELETE FROM public.categories WHERE user_id = current_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_category_catalog(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_category_catalog(uuid) TO authenticated;
