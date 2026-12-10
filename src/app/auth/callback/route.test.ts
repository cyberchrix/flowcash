import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCookieClient } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/server");

const origin = "https://availo.example";
const verifyOtp = vi.fn();
const exchangeCodeForSession = vi.fn();

describe("authentication callback", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(createCookieClient).mockResolvedValue({
      auth: { verifyOtp, exchangeCodeForSession },
    } as unknown as Awaited<ReturnType<typeof createCookieClient>>);
  });

  it("verifies the email link before redirecting to bank setup", async () => {
    verifyOtp.mockResolvedValue({ data: { session: {} }, error: null });

    const response = await GET(new Request(`${origin}/auth/callback?flow=signup&token_hash=example`));

    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "example", type: "email" });
    expect(response.headers.get("location")).toBe(`${origin}/onboarding`);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("returns an expired signup link to the auth screen", async () => {
    verifyOtp.mockResolvedValue({ error: { code: "otp_expired" } });

    const response = await GET(new Request(`${origin}/auth/callback?flow=signup&token_hash=expired`));

    expect(response.headers.get("location")).toBe(`${origin}/auth?error=confirmation`);
  });

  it("keeps the OAuth code exchange and blocks external redirects", async () => {
    exchangeCodeForSession.mockResolvedValue({ data: { session: {} }, error: null });

    const response = await GET(new Request(`${origin}/auth/callback?code=example&next=//elsewhere.example`));

    expect(exchangeCodeForSession).toHaveBeenCalledWith("example");
    expect(response.headers.get("location")).toBe(`${origin}/`);
  });

  it("resumes bank setup for a confirmed account with an unfinished setup", async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { session: { user: { user_metadata: { availo_bank_setup_pending: true } } } },
      error: null,
    });

    const response = await GET(new Request(`${origin}/auth/callback?code=example`));

    expect(response.headers.get("location")).toBe(`${origin}/onboarding`);
  });

  it("distinguishes a missing signup browser session from an expired link", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: { name: "AuthPKCEGrantCodeExchangeError" } });

    const response = await GET(new Request(`${origin}/auth/callback?flow=signup&code=example`));

    expect(response.headers.get("location")).toBe(`${origin}/auth?error=confirmation-session`);
  });
});
