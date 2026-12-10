import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCookieClient } from "@/lib/supabase/server";
import { signUpWithEmail } from "./signup";

vi.mock("@/lib/supabase/server");

const signUp = vi.fn();
const signOut = vi.fn();
const email = "test@example.com";
const password = "test-password";
const redirectTo = "https://availo.example/auth/callback?flow=signup";

describe("email signup", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(createCookieClient).mockResolvedValue({
      auth: { signUp, signOut },
    } as unknown as Awaited<ReturnType<typeof createCookieClient>>);
  });

  it("keeps the session and starts bank setup when confirmation is disabled", async () => {
    signUp.mockResolvedValue({ data: { session: {}, user: {} }, error: null });

    expect(await signUpWithEmail(email, password, redirectTo)).toBe("signed-in");
    expect(signUp).toHaveBeenCalledWith({
      email,
      password,
      options: { emailRedirectTo: redirectTo, data: { availo_bank_setup_pending: true } },
    });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("waits for confirmation when Supabase does not issue a session", async () => {
    signUp.mockResolvedValue({ data: { session: null, user: {} }, error: null });

    expect(await signUpWithEmail(email, password, redirectTo)).toBeNull();
  });
});
