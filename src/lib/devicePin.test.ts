import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readDevicePin, removeDevicePin, saveDevicePin, verifyDevicePin } from "./devicePin";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("device PIN", () => {
  it("verifies PINs, isolates users and preserves the retry delay across reads", async () => {
    const values = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };
    vi.stubGlobal("window", { localStorage, dispatchEvent: vi.fn() });
    vi.stubGlobal("crypto", webcrypto);

    await saveDevicePin("account-one", "123456");
    const saved = readDevicePin("account-one");
    expect(saved).toBeTruthy();
    expect(saved).not.toContain('"123456"');
    expect(readDevicePin("account-two")).toBeNull();
    expect(await verifyDevicePin("account-one", "123456")).toBe("valid");
    expect(await verifyDevicePin("account-one", "000000")).toBe("incorrect");

    for (let attempt = 2; attempt <= 4; attempt += 1) {
      expect(await verifyDevicePin("account-one", "000000")).toBe("incorrect");
    }
    expect(await verifyDevicePin("account-one", "000000")).toBe("wait");
    expect(await verifyDevicePin("account-one", "123456")).toBe("wait");
    removeDevicePin("account-one");
    expect(readDevicePin("account-one")).toBeNull();
  });
});
