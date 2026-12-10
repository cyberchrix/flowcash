import { describe, expect, it } from "vitest";
import { BANK_SETUP_PENDING } from "@/lib/bankSetup";
import { welcomeTourDeviceKey, welcomeTourKey } from "@/lib/welcomeTour";

describe("welcomeTourKey", () => {
  const newUser = (id: string, pending: boolean) => ({
    id,
    user_metadata: { [BANK_SETUP_PENDING]: pending },
  });

  it("uses a separate key for each new account on a previously used browser", () => {
    const seenKeys = new Set([welcomeTourDeviceKey]);
    const firstAccount = welcomeTourKey("/", newUser("first", false), false);
    expect(firstAccount).toBe(`${welcomeTourDeviceKey}.first`);
    seenKeys.add(firstAccount!);
    const secondAccount = welcomeTourKey("/", newUser("second", false), false);
    expect(secondAccount).toBe(`${welcomeTourDeviceKey}.second`);
    expect(seenKeys.has(secondAccount!)).toBe(false);
  });

  it("waits for authentication and completed bank setup on the synthesis", () => {
    expect(welcomeTourKey("/", null, true)).toBeNull();
    expect(welcomeTourKey("/", null, false)).toBeNull();
    expect(welcomeTourKey("/", newUser("first", true), false)).toBeNull();
    expect(welcomeTourKey("/onboarding", newUser("first", false), false)).toBeNull();
  });

  it("preserves the first visit on the auth page and for existing accounts", () => {
    expect(welcomeTourKey("/auth", null, false)).toBe(welcomeTourDeviceKey);
    expect(welcomeTourKey("/auth", newUser("first", true), false)).toBeNull();
    expect(welcomeTourKey("/", { id: "existing" }, false)).toBe(welcomeTourDeviceKey);
  });
});
