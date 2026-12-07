"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useLocale } from "@/contexts/LocaleContext";
import { isDevicePin, readDevicePin, removeDevicePin, saveDevicePin, verifyDevicePin } from "@/lib/devicePin";
import { deviceBiometricsAvailable, deviceBiometricsEnabled, enrollDeviceBiometrics, removeDeviceBiometrics, saveDeviceBiometrics } from "@/lib/deviceBiometrics";
import { useDevicePinRecord } from "./DeviceLock";
import { DevicePinInput } from "./DevicePinInput";

export function DevicePinSettings({ userId }: { userId: string }) {
  const { t } = useLocale();
  const record = useDevicePinRecord(userId);
  const enabled = Boolean(record);
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"devicePinIncorrect" | "devicePinWait" | "devicePinError" | "devicePinMismatch" | "deviceBiometricsSetupError" | null>(null);
  const [supported, setSupported] = useState(false);
  const [biometrics, setBiometrics] = useState(() => deviceBiometricsEnabled(userId));
  const [enrollmentRecord, setEnrollmentRecord] = useState<string | null>(null);
  const canEnroll = Boolean(enrollmentRecord && enrollmentRecord === record);

  useEffect(() => {
    let active = true;
    deviceBiometricsAvailable().then((available) => {
      if (active) setSupported(available);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const verifyCurrentPin = async () => {
    const result = await verifyDevicePin(userId, pin);
    if (result === "valid") return true;
    setError(result === "wait" ? "devicePinWait" : "devicePinIncorrect");
    return false;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !isDevicePin(pin)) return;
    if (!enabled && pin !== confirmation) {
      setError("devicePinMismatch");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      if (!enabled) {
        await saveDevicePin(userId, pin);
      } else {
        if (await verifyCurrentPin()) {
          removeDevicePin(userId);
          setBiometrics(false);
          setEnrollmentRecord(null);
        }
      }
    } catch {
      setError("devicePinError");
    } finally {
      setPin("");
      setConfirmation("");
      setBusy(false);
    }
  };

  const authorizeBiometricsChange = async () => {
    if (busy || !isDevicePin(pin)) return;
    setBusy(true);
    setError(null);
    try {
      if (!await verifyCurrentPin()) return;
      if (biometrics) {
        removeDeviceBiometrics(userId);
        setBiometrics(false);
      } else {
        setEnrollmentRecord(record);
      }
    } catch {
      setError("devicePinError");
    } finally {
      setPin("");
      setBusy(false);
    }
  };

  const enroll = async () => {
    if (busy || !canEnroll) return;
    setBusy(true);
    setError(null);
    try {
      const credential = await enrollDeviceBiometrics(userId);
      if (readDevicePin(userId) !== enrollmentRecord) return;
      saveDeviceBiometrics(userId, credential);
      setBiometrics(true);
      setEnrollmentRecord(null);
    } catch {
      setError("deviceBiometricsSetupError");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-gray-300">{t(enabled ? "devicePinEnabled" : "devicePinDescription")}</p>
      <DevicePinInput label={t(enabled ? "devicePinCurrent" : "devicePinLabel")} value={pin} onChange={setPin} disabled={busy} />
      {!enabled && (
        <DevicePinInput label={t("devicePinConfirm")} value={confirmation} onChange={setConfirmation} disabled={busy} />
      )}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{t(error)}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !isDevicePin(pin) || (!enabled && !isDevicePin(confirmation))}
          className="rounded-xl bg-flow-primary px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">
          {t(enabled ? "devicePinDisable" : "devicePinEnable")}
        </button>
        {enabled && (supported || biometrics) && (
          <button type="button" disabled={busy || (!canEnroll && !isDevicePin(pin))}
            onClick={canEnroll ? enroll : authorizeBiometricsChange}
            className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium disabled:opacity-50 dark:border-white/10">
            {t(canEnroll ? "deviceBiometricsContinue" : biometrics ? "deviceBiometricsDisable" : "deviceBiometricsEnable")}
          </button>
        )}
      </div>
      {enabled && <p className="text-xs text-gray-500 dark:text-gray-400">
        {t(biometrics ? "deviceBiometricsEnabled" : !supported ? "deviceBiometricsUnavailable" : canEnroll ? "deviceBiometricsReady" : "deviceBiometricsHint")}
      </p>}
    </form>
  );
}
