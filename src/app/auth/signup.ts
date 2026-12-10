"use server";

import { createCookieClient } from "@/lib/supabase/server";
import { BANK_SETUP_PENDING } from "@/lib/bankSetup";

export async function signUpWithEmail(email: string, password: string, redirectTo: string) {
  const supabase = await createCookieClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: redirectTo, data: { [BANK_SETUP_PENDING]: true } },
  });

  if (!error && data.session) return "signed-in";
  switch (error?.code) {
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "authSignupRateLimited";
    case "email_address_not_authorized":
      return "authSignupEmailNotAllowed";
    case "email_address_invalid":
      return "authSignupEmailInvalid";
    case "weak_password":
      return "authSignupWeakPassword";
  }
  if (error?.status === 429) return "authSignupRateLimited";
  if (error || !data.user) return "authSignupFailed";
  return null;
}
