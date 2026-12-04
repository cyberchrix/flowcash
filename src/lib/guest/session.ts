import { User } from "@supabase/supabase-js";

export const GUEST_USER_ID = "guest";
const SESSION_KEY = "availo.guest";

export function isGuestSession() {
  return typeof window !== "undefined" && window.localStorage.getItem(SESSION_KEY) === "1";
}

export function isGuestUser(userId: string | null | undefined) {
  return userId === GUEST_USER_ID;
}

export function enterGuest() {
  window.localStorage.setItem(SESSION_KEY, "1");
}

export function leaveGuest() {
  window.localStorage.removeItem(SESSION_KEY);
}

export function guestUser(): User {
  return {
    id: GUEST_USER_ID,
    aud: "authenticated",
    email: "invite@availo.app",
    app_metadata: { provider: "guest" },
    user_metadata: { full_name: "Invité" },
    created_at: "2026-01-01T00:00:00.000Z",
    identities: [],
    role: "authenticated",
  } as User;
}
