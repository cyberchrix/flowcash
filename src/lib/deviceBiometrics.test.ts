import { createHash, generateKeyPairSync, sign, webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyDeviceAssertion } from "./deviceBiometrics";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("device verification", () => {
  it("only accepts a signed assertion for the expected challenge, origin and verified user", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const origin = "https://availo.example";
    const rpId = new URL(origin).hostname;
    const challenge = new Uint8Array(32).fill(10);
    const clientData = new TextEncoder().encode(JSON.stringify({
      type: "webauthn.get",
      origin,
      challenge: Buffer.from(challenge).toString("base64url"),
      crossOrigin: false,
    }));
    const auth = new Uint8Array(37);
    auth.set(createHash("sha256").update(rpId).digest());
    const signAssertion = (flags: number) => {
      auth[32] = flags;
      const hash = createHash("sha256").update(clientData).digest();
      return Uint8Array.from(sign("sha256", Buffer.concat([auth, hash]), privateKey)).buffer;
    };
    const assertion = {
      origin,
      rpId,
      challenge,
      publicKey: publicKey.export({ format: "der", type: "spki" }).toString("base64url"),
      clientData: clientData.buffer,
      authenticatorData: auth.buffer,
      signature: signAssertion(0x05),
    };

    await expect(verifyDeviceAssertion(assertion)).resolves.toBe(true);
    await expect(verifyDeviceAssertion({ ...assertion, challenge: new Uint8Array(32) })).resolves.toBe(false);
    await expect(verifyDeviceAssertion({ ...assertion, origin: "https://other.example" })).resolves.toBe(false);
    await expect(verifyDeviceAssertion({ ...assertion, rpId: "other.example" })).resolves.toBe(false);
    await expect(verifyDeviceAssertion({ ...assertion, signature: new ArrayBuffer(8) })).resolves.toBe(false);
    await expect(verifyDeviceAssertion({ ...assertion, signature: signAssertion(0x01) })).resolves.toBe(false);
  });
});
