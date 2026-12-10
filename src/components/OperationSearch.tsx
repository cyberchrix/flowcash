"use client";

import Link from "next/link";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { useLocale } from "@/contexts/LocaleContext";

export function OperationSearch({ inHistory }: { inHistory: boolean }) {
  const { t } = useLocale();
  return (
    <Link
      href={inHistory ? "#operation-history-search" : "/transactions"}
      aria-label={t("searchTransactions")}
      aria-current={inHistory ? "page" : undefined}
      className={`flex size-10 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-flow-primary ${inHistory
        ? "bg-flow-primary/10 text-flow-primary"
        : "text-gray-500 hover:text-gray-900 dark:text-[#A6ADBE] dark:hover:text-white"}`}
    >
      <MagnifyingGlassIcon aria-hidden="true" className="size-5" />
    </Link>
  );
}
