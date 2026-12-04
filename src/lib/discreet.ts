const STORAGE_KEY = "availo.discreet";

export const HIDDEN_AMOUNT = "••••";

let enabled = false;
const listeners = new Set<() => void>();

function remember(value: boolean) {
  enabled = value;
  if (typeof document === "undefined") return;
  if (value) document.documentElement.dataset.discreet = "1";
  else delete document.documentElement.dataset.discreet;
}

export function discreetAmounts() {
  return enabled;
}

export function maskAmount(formatted: string) {
  return enabled ? HIDDEN_AMOUNT : formatted;
}

export function readDiscreet() {
  if (typeof window === "undefined") return false;
  remember(localStorage.getItem(STORAGE_KEY) === "1");
  return enabled;
}

export function subscribeDiscreet(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function writeDiscreet(value: boolean) {
  remember(value);
  localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  listeners.forEach((listener) => listener());
}

export function toggleDiscreet() {
  writeDiscreet(!enabled);
}
