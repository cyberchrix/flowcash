"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { FingerPrintIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { useAuth } from "@/hooks/useAuth";
import { useLocale } from "@/contexts/LocaleContext";
import { isGuestUser } from "@/lib/guest/session";
import { isDevicePin, readDevicePin, removeDevicePin, subscribeToDevicePin, verifyDevicePin } from "@/lib/devicePin";
import { deviceBiometricsEnabled, verifyDeviceBiometrics } from "@/lib/deviceBiometrics";
import { supabase } from "@/lib/supabase";
import { LoadingScreen } from "./LoadingScreen";
import { DevicePinInput } from "./DevicePinInput";

const serverSnapshot = () => null;

export function useDevicePinRecord(userId: string) {
  return useSyncExternalStore(subscribeToDevicePin, () => readDevicePin(userId), serverSnapshot);
}

export function DeviceLock({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user || isGuestUser(user.id)) return children;
  return <AccountDeviceLock key={user.id} userId={user.id}>{children}</AccountDeviceLock>;
}

function AccountDeviceLock({ userId, children }: { userId: string; children: ReactNode }) {
  const record = useDevicePinRecord(userId);
  const [unlocked, setUnlocked] = useState<string | null>(null);
  const [cycle, setCycle] = useState(0);
  const generation = useRef(0);

  useEffect(() => {
    if (!record) return;
    const lock = () => {
      generation.current += 1;
      setUnlocked(null);
      setCycle((current) => current + 1);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") lock();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) lock();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", lock);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", lock);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [record]);

  if (!record || unlocked === record) return children;

  const unlock = async (pin: string) => {
    const currentGeneration = generation.current;
    const result = await verifyDevicePin(userId, pin);
    if (result === "valid" && currentGeneration === generation.current && document.visibilityState === "visible") {
      setUnlocked(record);
    }
    return result;
  };

  const unlockWithDevice = async () => {
    const verified = await verifyDeviceBiometrics(userId);
    if (verified && readDevicePin(userId) === record && document.visibilityState === "visible") {
      setUnlocked(record);
      return true;
    }
    return false;
  };

  return <DeviceUnlockForm key={cycle} userId={userId} onUnlock={unlock}
    onDeviceUnlock={deviceBiometricsEnabled(userId) ? unlockWithDevice : undefined} />;
}

function DeviceUnlockForm({ userId, onUnlock, onDeviceUnlock }: {
  userId: string;
  onUnlock: (pin: string) => ReturnType<typeof verifyDevicePin>;
  onDeviceUnlock?: () => Promise<boolean>;
}) {
  const { t } = useLocale();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState<"pin" | "device" | "reset" | null>(null);
  const checking = useRef(false);
  const [error, setError] = useState<"devicePinIncorrect" | "devicePinWait" | "devicePinError" | "deviceBiometricsError" | null>(null);

  const verify = async (value: string) => {
    if (checking.current || busy || !isDevicePin(value)) return;
    checking.current = true;
    setBusy("pin");
    setError(null);
    try {
      const result = await onUnlock(value);
      if (result !== "valid") setError(result === "wait" ? "devicePinWait" : "devicePinIncorrect");
    } catch {
      setError("devicePinError");
    } finally {
      checking.current = false;
      setPin("");
      setBusy(null);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void verify(pin);
  };

  const reset = async () => {
    if (busy || !window.confirm(t("devicePinResetConfirm"))) return;
    setBusy("reset");
    setError(null);
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      removeDevicePin(userId);
      window.location.replace("/auth");
    } catch {
      setError("devicePinError");
    } finally {
      setBusy(null);
    }
  };

  const unlockWithDevice = async () => {
    if (checking.current || busy || !onDeviceUnlock) return;
    checking.current = true;
    setBusy("device");
    setError(null);
    try {
      if (!await onDeviceUnlock()) setError("deviceBiometricsError");
    } catch {
      setError("deviceBiometricsError");
    } finally {
      checking.current = false;
      setBusy(null);
    }
  };

  return (
    <main className="fixed inset-0 z-[190] grid min-h-dvh place-items-center overflow-y-auto bg-[#F5F7FA] px-5 py-8 dark:bg-[#0B0C10]">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-[28px] border border-gray-200 bg-white p-6 text-center dark:border-white/10 dark:bg-[#17191F]">
        <LockClosedIcon aria-hidden="true" className="mx-auto size-7 text-flow-primary" />
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">{t("devicePinLocked")}</h1>
        <div className="mx-auto max-w-[19rem]">
          <DevicePinInput autoFocus label={t("devicePinLabel")} value={pin} onChange={(value) => {
            setPin(value);
            void verify(value);
          }} disabled={Boolean(busy)} />
        </div>
        {onDeviceUnlock && (
          <button type="button" disabled={Boolean(busy)} onClick={unlockWithDevice}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-gray-200 px-3 text-sm font-medium text-gray-900 disabled:opacity-50 dark:border-white/10 dark:text-white">
            <FingerPrintIcon aria-hidden="true" className="size-5 text-flow-primary" />
            {t("deviceBiometricsUnlock")}
          </button>
        )}
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{t(error)}</p>}
        {busy && busy !== "reset" && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{t(busy === "device" ? "deviceBiometricsChecking" : "devicePinChecking")}</p>}
        <button type="button" disabled={Boolean(busy)} onClick={reset} className="text-sm text-gray-600 underline-offset-4 hover:underline dark:text-gray-300">
          {t("devicePinForgot")}
        </button>
      </form>
    </main>
  );
}
