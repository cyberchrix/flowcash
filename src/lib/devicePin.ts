import { removeDeviceBiometrics } from "./deviceBiometrics";

const PIN_CHANGE = "availo-device-pin";
const PIN_ITERATIONS = 600_000;
const MAX_ATTEMPTS = 5;
const RETRY_DELAY = 30_000;

type PinRecord = { salt: string; hash: string };
type PinAttempts = { hash: string; count: number; retryAt: number };

const pinKey = (userId: string) => `availo.device-pin.${userId}`;
const attemptsKey = (userId: string) => `${pinKey(userId)}.attempts`;

export function isDevicePin(value: string) {
  return /^\d{6}$/.test(value);
}

export function readDevicePin(userId: string) {
  return window.localStorage.getItem(pinKey(userId));
}

export function subscribeToDevicePin(listener: () => void) {
  window.addEventListener(PIN_CHANGE, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(PIN_CHANGE, listener);
    window.removeEventListener("storage", listener);
  };
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function derivePin(pin: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const saltBytes = Uint8Array.from(salt.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes, iterations: PIN_ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return hex(new Uint8Array(bits));
}

export async function saveDevicePin(userId: string, pin: string) {
  if (!isDevicePin(pin)) throw new Error("Invalid device PIN.");
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await derivePin(pin, salt);
  const record: PinRecord = { salt, hash };
  window.localStorage.setItem(pinKey(userId), JSON.stringify(record));
  window.dispatchEvent(new Event(PIN_CHANGE));
}

export function removeDevicePin(userId: string) {
  removeDeviceBiometrics(userId);
  window.localStorage.removeItem(pinKey(userId));
  window.localStorage.removeItem(attemptsKey(userId));
  window.dispatchEvent(new Event(PIN_CHANGE));
}

export async function verifyDevicePin(userId: string, pin: string): Promise<"valid" | "incorrect" | "wait"> {
  if (!isDevicePin(pin)) return "incorrect";
  const saved = readDevicePin(userId);
  if (!saved) return "incorrect";
  const record = JSON.parse(saved) as PinRecord;
  if (!/^[a-f0-9]{32}$/.test(record.salt) || !/^[a-f0-9]{64}$/.test(record.hash)) throw new Error("Invalid PIN record.");

  const rawAttempts = window.localStorage.getItem(attemptsKey(userId));
  const attempts = rawAttempts ? JSON.parse(rawAttempts) as PinAttempts : null;
  const now = Date.now();
  if (attempts?.hash === record.hash && attempts.retryAt > now) return "wait";
  const count = attempts?.hash === record.hash && attempts.retryAt === 0 ? attempts.count + 1 : 1;
  const retryAt = count >= MAX_ATTEMPTS ? now + RETRY_DELAY : 0;
  window.localStorage.setItem(attemptsKey(userId), JSON.stringify({ hash: record.hash, count, retryAt }));

  const hash = await derivePin(pin, record.salt);
  let difference = 0;
  for (let index = 0; index < hash.length; index += 1) {
    difference |= hash.charCodeAt(index) ^ record.hash.charCodeAt(index);
  }
  if (difference !== 0 || readDevicePin(userId) !== saved) return retryAt ? "wait" : "incorrect";
  window.localStorage.removeItem(attemptsKey(userId));
  return "valid";
}
