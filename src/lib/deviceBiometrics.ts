const ES256 = -7;
const USER_PRESENT_AND_VERIFIED = 0x05;

type DeviceCredential = { id: string; publicKey: string };

export const deviceBiometricsKey = (userId: string) => `availo.device-biometric.${userId}`;

function encode(buffer: ArrayBuffer | Uint8Array) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decode(value: string) {
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
}

function readCredential(userId: string): DeviceCredential | null {
  if (typeof window === "undefined") return null;
  const saved = window.localStorage.getItem(deviceBiometricsKey(userId));
  if (!saved) return null;
  try {
    const credential = JSON.parse(saved) as Partial<DeviceCredential>;
    return typeof credential.id === "string" && typeof credential.publicKey === "string"
      ? { id: credential.id, publicKey: credential.publicKey }
      : null;
  } catch {
    return null;
  }
}

export function deviceBiometricsEnabled(userId: string) {
  return Boolean(readCredential(userId));
}

export async function deviceBiometricsAvailable() {
  return typeof PublicKeyCredential !== "undefined" &&
    typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function" &&
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
}

export async function enrollDeviceBiometrics(userId: string) {
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const result = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { id: location.hostname, name: "Availo" },
      user: {
        id: new TextEncoder().encode(userId),
        name: "Availo",
        displayName: "Availo",
      },
      pubKeyCredParams: [{ type: "public-key", alg: ES256 }],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "discouraged",
      },
      attestation: "none",
      timeout: 60_000,
    },
  });
  if (!(result instanceof PublicKeyCredential) || !(result.response instanceof AuthenticatorAttestationResponse)) {
    throw new Error("Missing platform credential.");
  }
  const clientData = JSON.parse(new TextDecoder().decode(result.response.clientDataJSON));
  const publicKey = result.response.getPublicKey();
  if (clientData.type !== "webauthn.create" || clientData.origin !== location.origin ||
      clientData.challenge !== encode(challenge) || clientData.crossOrigin ||
      result.response.getPublicKeyAlgorithm() !== ES256 || !publicKey) {
    throw new Error("Invalid platform credential.");
  }
  await crypto.subtle.importKey("spki", publicKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  return { id: result.id, publicKey: encode(publicKey) };
}

export function saveDeviceBiometrics(userId: string, credential: DeviceCredential) {
  window.localStorage.setItem(deviceBiometricsKey(userId), JSON.stringify(credential));
}

export function removeDeviceBiometrics(userId: string) {
  window.localStorage.removeItem(deviceBiometricsKey(userId));
}

// Authenticators return an ASN.1 DER sequence. Web Crypto expects 32-byte r and s values.
function webCryptoSignature(signature: Uint8Array) {
  if (signature.length < 8 || signature.length > 72 ||
      signature[0] !== 0x30 || signature[1] !== signature.length - 2) return null;
  const raw = new Uint8Array(64);
  let offset = 2;
  for (const index of [0, 32]) {
    const length = signature[offset + 1];
    if (signature[offset] !== 0x02 || !length || length > 33 || offset + 2 + length > signature.length) return null;
    const integer = signature.subarray(offset + 2, offset + 2 + length);
    const padded = integer[0] === 0;
    if (integer[0] >= 0x80 || (padded && integer.length > 1 && integer[1] < 0x80)) return null;
    const magnitude = padded ? integer.subarray(1) : integer;
    if (magnitude.length > 32) return null;
    raw.set(magnitude, index + 32 - magnitude.length);
    offset += 2 + length;
  }
  return offset === signature.length ? raw : null;
}

export async function verifyDeviceAssertion(input: {
  origin: string;
  rpId: string;
  challenge: Uint8Array;
  publicKey: string;
  clientData: ArrayBuffer;
  authenticatorData: ArrayBuffer;
  signature: ArrayBuffer;
}) {
  const client = JSON.parse(new TextDecoder().decode(input.clientData));
  if (client.type !== "webauthn.get" || client.origin !== input.origin ||
      client.challenge !== encode(input.challenge) || client.crossOrigin) return false;

  const authenticator = new Uint8Array(input.authenticatorData);
  const rpHash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input.rpId)));
  if (authenticator.length < 37 ||
      (authenticator[32] & USER_PRESENT_AND_VERIFIED) !== USER_PRESENT_AND_VERIFIED ||
      !rpHash.every((byte, index) => byte === authenticator[index])) return false;

  const signature = webCryptoSignature(new Uint8Array(input.signature));
  if (!signature) return false;
  const key = await crypto.subtle.importKey("spki", decode(input.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", input.clientData));
  const signed = new Uint8Array(authenticator.length + hash.length);
  signed.set(authenticator);
  signed.set(hash, authenticator.length);
  return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, signed);
}

export async function verifyDeviceBiometrics(userId: string) {
  const credential = readCredential(userId);
  if (!credential) return false;
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const result = await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: location.hostname,
      allowCredentials: [{ id: decode(credential.id), type: "public-key", transports: ["internal"] }],
      userVerification: "required",
      timeout: 60_000,
    },
  });
  if (!(result instanceof PublicKeyCredential) || result.id !== credential.id ||
      !(result.response instanceof AuthenticatorAssertionResponse)) return false;
  return verifyDeviceAssertion({
    origin: location.origin,
    rpId: location.hostname,
    challenge,
    publicKey: credential.publicKey,
    clientData: result.response.clientDataJSON,
    authenticatorData: result.response.authenticatorData,
    signature: result.response.signature,
  });
}
