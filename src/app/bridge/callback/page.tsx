"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useLocale } from "@/contexts/LocaleContext";
import { BANK_SETUP_PATH } from "@/lib/bankSetup";
import { completeBankSetup } from "@/lib/supabase/bankSetup";

function BridgeCallback() {
  const router = useRouter();
  const params = useSearchParams();
  const { t } = useLocale();
  const [error, setError] = useState("");
  const setup = params.get("setup") === "1";
  const sync = useRef<Promise<{ imported?: number; accounts?: number }> | null>(null);

  useEffect(() => {
    if (params.get("success") === "false") {
      router.replace(setup ? BANK_SETUP_PATH : "/transactions");
      return;
    }
    let cancelled = false;
    sync.current ??= fetch("/api/bridge/sync", { method: "POST" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || t("bridgeFailed"));
        return body;
      });
    sync.current
      .then(async (body) => {
        if (cancelled) return;
        if (!setup) {
          router.replace(`/transactions?bridge=${body.imported ?? 0}`);
          return;
        }
        if (!body.accounts) {
          router.replace(`${BANK_SETUP_PATH}?error=empty`);
          return;
        }
        await completeBankSetup();
        if (!cancelled) router.replace("/");
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : t("bridgeFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [params, router, setup, t]);

  if (error) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-red-400">{error}</p>
        <button type="button" onClick={() => router.replace(setup ? BANK_SETUP_PATH : "/transactions")} className="text-sm font-semibold text-gray-900 dark:text-white">
          {t(setup ? "bankSetupBack" : "transactions")}
        </button>
      </main>
    );
  }

  return <LoadingScreen />;
}

export default function BridgeCallbackPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <BridgeCallback />
    </Suspense>
  );
}
