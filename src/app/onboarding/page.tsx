"use client";

import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUpTrayIcon, BuildingLibraryIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useLocale } from "@/contexts/LocaleContext";
import { useAuth } from "@/hooks/useAuth";
import { needsBankSetup } from "@/lib/bankSetup";
import { completeBankSetup } from "@/lib/supabase/bankSetup";
import { stageImport } from "@/lib/transactions/pendingImport";

export default function OnboardingPage() {
  return <Suspense fallback={<LoadingScreen />}><BankSetup /></Suspense>;
}

function BankSetup() {
  const { user, loading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState(false);
  const pending = user && needsBankSetup(user);
  const awaitingAccounts = params.get("error") === "empty";

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/auth");
    else if (!pending) router.replace("/");
  }, [loading, pending, router, user]);

  if (loading || !pending) return <LoadingScreen />;

  const startConnection = async () => {
    setConnecting(true);
    setConnectionError(false);
    try {
      if (awaitingAccounts) {
        const response = await fetch("/api/bridge/sync", { method: "POST" });
        const body: { accounts?: number } = await response.json();
        if (!response.ok) throw new Error("Bank synchronization unavailable");
        if (!body.accounts) {
          setConnecting(false);
          return;
        }
        await completeBankSetup();
        router.replace("/");
        return;
      }
      const response = await fetch("/api/bridge/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setup: true }),
      });
      const body: { url?: string } = await response.json();
      if (!response.ok || !body.url) throw new Error("Bank connection unavailable");
      window.location.assign(body.url);
    } catch {
      setConnectionError(true);
      setConnecting(false);
    }
  };

  const option = "flex w-full items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-left text-gray-900 hover:border-flow-primary focus-visible:outline-2 focus-visible:outline-flow-primary dark:border-white/10 dark:bg-[#17191F] dark:text-white dark:hover:border-flow-primary";
  const icon = "grid size-10 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200";
  const details = "mt-0.5 block text-sm text-gray-600 dark:text-gray-400";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Image src="/availo-mark.svg" alt="Availo" width={72} height={36} className="mb-5 self-start" />
      <h1 className="text-2xl font-semibold tracking-tight text-gray-950 dark:text-white">{t("bankSetupTitle")}</h1>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t("bankSetupDescription")}</p>
      <div className="mt-6 grid gap-3">
        <label className={`${option} cursor-pointer focus-within:outline-2 focus-within:outline-flow-primary`}>
          <input
            type="file"
            accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            disabled={connecting}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (!file) return;
              stageImport(file);
              router.push("/transactions?setup=import");
            }}
          />
          <span className={icon}><ArrowUpTrayIcon aria-hidden="true" className="size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t("bankSetupImport")}</span>
            <span className={details}>{t("bankSetupImportFormats")}</span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-gray-500" />
        </label>
        <button type="button" disabled={connecting} onClick={() => void startConnection()} className={`${option} disabled:opacity-60`}>
          <span className={icon}><BuildingLibraryIcon aria-hidden="true" className="size-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t(connecting ? "bankSetupConnecting" : awaitingAccounts ? "refreshBank" : "connectBank")}</span>
            <span className={details}>{t("bankSetupConnectDetails")}</span>
          </span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-gray-500" />
        </button>
      </div>
      {(connectionError || params.get("error") === "connection") && (
        <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-300">{t("bridgeFailed")}</p>
      )}
      {awaitingAccounts && !connectionError && (
        <p role="status" className="mt-4 text-sm text-gray-700 dark:text-gray-300">{t("bankSetupNoAccounts")}</p>
      )}
    </main>
  );
}
