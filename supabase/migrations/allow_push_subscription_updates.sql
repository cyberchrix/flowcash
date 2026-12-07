-- Re-registering an existing endpoint updates its encryption keys.
DROP POLICY IF EXISTS "Users can update their own push subscriptions" ON public.push_subscriptions;

CREATE POLICY "Users can update their own push subscriptions"
  ON public.push_subscriptions FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
