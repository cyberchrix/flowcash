import { createCookieClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { BANK_SETUP_PATH, needsBankSetup } from "@/lib/bankSetup";

export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const isSignup = searchParams.get("flow") === "signup";
  const redirect = (path: string) => NextResponse.redirect(new URL(path, origin), {
    headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });

  const failurePath = isSignup ? "/auth?error=confirmation" : "/auth?error=callback";
  const supabase = await createCookieClient();
  const result = isSignup && tokenHash
    ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" })
    : code ? await supabase.auth.exchangeCodeForSession(code) : null;

  if (isSignup && code && !tokenHash && (
    result?.error?.name === "AuthPKCEGrantCodeExchangeError" ||
    result?.error?.code === "bad_code_verifier" ||
    result?.error?.code === "flow_state_not_found"
  )) {
    return redirect("/auth?error=confirmation-session");
  }
  if (!result || result.error || !result.data.session) return redirect(failurePath);

  const path = searchParams.get("next");
  if (isSignup || (result.data.session.user && needsBankSetup(result.data.session.user))) {
    return redirect(BANK_SETUP_PATH);
  }
  const next = new URL(path?.startsWith("/") && !path.startsWith("//") ? path : "/", origin);
  return redirect(next.origin === origin ? next.href : "/");
}
