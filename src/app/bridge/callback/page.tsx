"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useLocale } from "@/contexts/LocaleContext";

function BridgeCallback() {
  const router = useRouter();
  const params = useSearchParams();
  const { t } = useLocale();
  const [error, setError] = useState("");

  useEffect(() => {
    if (params.get("success") === "false") {
      router.replace("/transactions");
      return;
    }
    let cancelled = false;
    fetch("/api/bridge/sync", { method: "POST" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || t("bridgeFailed"));
        if (!cancelled) router.replace(`/transactions?bridge=${body.imported ?? 0}`);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : t("bridgeFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [params, router, t]);

  if (error) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-red-400">{error}</p>
        <button type="button" onClick={() => router.replace("/transactions")} className="text-sm font-semibold text-white">
          {t("transactions")}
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
