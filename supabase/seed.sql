-- Initialize user settings without pre-populating the category catalog.
CREATE OR REPLACE FUNCTION public.create_default_categories_for_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.user_settings (user_id, salary_net, currency)
  VALUES (NEW.id, 0, 'EUR')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Settings can also be created on the first read.
  RAISE WARNING 'Could not initialize Availo user settings (%)', SQLSTATE;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.create_default_categories_for_user();
