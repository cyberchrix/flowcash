// Client-side helpers for Web Push subscription management.

type PushSubscriptionErrorCode = "configuration" | "permission" | "worker" | "browser" | "unavailable" | "session" | "save";

export class PushSubscriptionError extends Error {
  constructor(readonly code: PushSubscriptionErrorCode) {
    super(code);
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export async function getPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export async function showTestNotification(title: string, body: string): Promise<boolean> {
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return false;

  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) throw new Error("No active service worker.");
  await registration.showNotification(title, {
    body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { url: "/calendar" },
    tag: "availo-test-reminder",
  });
  return true;
}

export async function subscribeToPush(): Promise<boolean> {
  if (!isPushSupported()) {
    throw new PushSubscriptionError("browser");
  }

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidPublicKey) {
    throw new PushSubscriptionError("configuration");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new PushSubscriptionError("permission");
  }

  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) throw new PushSubscriptionError("worker");

  let subscription = await registration.pushManager.getSubscription();
  const created = !subscription;
  if (!subscription) {
    let applicationServerKey: Uint8Array;
    try {
      applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
      if (applicationServerKey.length !== 65 || applicationServerKey[0] !== 4) throw new PushSubscriptionError("configuration");
    } catch {
      throw new PushSubscriptionError("configuration");
    }
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as BufferSource,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "NotAllowedError") throw new PushSubscriptionError("permission");
      if (error instanceof Error && /push service not available/i.test(error.message)) throw new PushSubscriptionError("unavailable");
      throw new PushSubscriptionError("browser");
    }
  }

  try {
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subscription),
    });
    if (!res.ok) throw new PushSubscriptionError(res.status === 401 ? "session" : "save");
  } catch (error) {
    if (created) await subscription.unsubscribe().catch(() => undefined);
    throw error instanceof PushSubscriptionError ? error : new PushSubscriptionError("save");
  }

  return true;
}

export async function unsubscribeFromPush(): Promise<boolean> {
  if (!isPushSupported()) return false;

  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return true;

  await fetch("/api/push/unsubscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });

  await subscription.unsubscribe();
  return true;
}
