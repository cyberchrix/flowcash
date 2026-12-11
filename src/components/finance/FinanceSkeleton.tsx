"use client";

import { useLocale } from "@/contexts/LocaleContext";

import type { ReactNode } from "react";
import type { MessageKey } from "@/lib/i18n/messages";

const card = "rounded-[24px] border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-[#17191F]";

function FinanceSkeletonFrame({ label, children }: { label: MessageKey; children: ReactNode }) {
  const { t } = useLocale();

  return (
    <main
      data-availo-loading=""
      className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-[#F5F7FA] px-4 dark:bg-[#0B0C10] lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none"
    >
      <div role="status" className="sr-only">{t(label)}</div>
      <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col gap-4 pb-[calc(4.625rem+max(0.75rem,env(safe-area-inset-bottom)))] lg:pb-4">
        <div className="flex h-[var(--availo-header,4rem)] shrink-0 items-center gap-2">
          <div className="finance-placeholder size-9 rounded-full lg:order-last" />
          <div className="flex-1" />
          <div className="finance-placeholder size-6 rounded-full lg:hidden" />
          <div className="finance-placeholder ml-2 size-6 rounded-full lg:hidden" />
        </div>

        {children}
      </div>
    </main>
  );
}

function OperationRowsSkeleton() {
  return (
    <div className="mt-2 flex flex-1 flex-col divide-y divide-gray-200 dark:divide-white/10">
      {Array.from({ length: 10 }, (_, row) => (
        <div key={row} className={`min-h-12 flex-1 items-center gap-3 ${row < 5 ? "flex" : "hidden lg:flex"}`}>
          <div className="finance-placeholder size-10 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className={`finance-placeholder h-3 rounded-full ${row % 2 ? "w-3/5" : "w-4/5"}`} />
            <div className="finance-placeholder h-2 w-12 rounded-full" />
          </div>
          <div className="finance-placeholder h-3 w-14 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function SynthesisSkeleton({ showAccount = false }: { showAccount?: boolean }) {
  return (
    <FinanceSkeletonFrame label="synthesisLoading">
      {showAccount && (
        <div className="flex h-14 items-center justify-between rounded-2xl border border-gray-200 bg-white px-4 dark:border-white/10 dark:bg-[#17191F]">
          <div className="space-y-2">
            <div className="finance-placeholder h-3 w-28 rounded-full" />
            <div className="finance-placeholder h-2 w-14 rounded-full" />
          </div>
          <div className="finance-placeholder size-3 rounded-full" />
        </div>
      )}

      <div className="space-y-5 rounded-[24px] border border-gray-200 bg-white px-6 py-4 dark:border-white/10 dark:bg-[#17191F]">
        <div className="flex items-center justify-between gap-3">
          <div className="finance-placeholder h-3 w-32 rounded-full" />
          <div className="flex gap-2">
            <div className="finance-placeholder size-9 rounded-full" />
            <div className="finance-placeholder size-9 rounded-full" />
          </div>
        </div>
        <div className="finance-placeholder h-11 w-36 rounded-2xl" />
        <div className="flex items-center justify-between gap-3">
          <div className="finance-placeholder h-3 w-24 rounded-full" />
          <div className="finance-placeholder h-7 w-20 rounded-full" />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F] lg:min-h-52">
        <div className="finance-placeholder h-4 w-24 rounded-full" />
        <div className="finance-placeholder mt-3 h-9 rounded-full" />
        <OperationRowsSkeleton />
      </div>
    </FinanceSkeletonFrame>
  );
}

export function ChartsSkeleton() {
  return (
    <FinanceSkeletonFrame label="chartsLoading">
      <div className={`${card} flex items-center justify-between gap-4`}>
        <div className="finance-placeholder h-4 w-40 rounded-full" />
        <div className="finance-placeholder h-8 w-16 shrink-0 rounded-xl" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:grid lg:min-h-64 lg:grid-cols-2">
        <div className={`${card} overflow-hidden lg:flex lg:flex-col`}>
          <div className="finance-placeholder h-4 w-32 rounded-full" />
          <div className="mt-5 space-y-3 lg:flex lg:flex-1 lg:flex-col lg:space-y-0">
            {Array.from({ length: 7 }, (_, row) => (
              <div key={row} className={`grid-cols-4 gap-3 border-b border-gray-100 pb-3 dark:border-white/5 lg:min-h-9 lg:flex-1 lg:items-center lg:pb-0 ${row < 4 ? "grid" : "hidden lg:grid"}`}>
                <div className="finance-placeholder h-3 w-4/5 rounded-full" />
                <div className="finance-placeholder h-3 w-3/4 justify-self-end rounded-full" />
                <div className="finance-placeholder h-3 w-3/4 justify-self-end rounded-full" />
                <div className="finance-placeholder h-3 w-3/4 justify-self-end rounded-full" />
              </div>
            ))}
          </div>
        </div>
        <div className={`${card} flex min-h-0 flex-1 flex-col`}>
          <div className="finance-placeholder h-4 w-28 rounded-full" />
          <div className="mt-5 flex min-h-16 flex-1 items-end justify-around gap-3 border-b border-gray-200 dark:border-white/10 lg:min-h-40">
            {[44, 72, 58, 88, 65, 78].map((height) => (
              <div key={height} className="finance-placeholder w-full max-w-9 rounded-t-md lg:max-w-16" style={{ height: `${height}%` }} />
            ))}
          </div>
        </div>
      </div>
    </FinanceSkeletonFrame>
  );
}

export function BudgetSkeleton() {
  return (
    <FinanceSkeletonFrame label="budgetLoading">
      <div className="flex h-11 items-center justify-center gap-6">
        <div className="finance-placeholder size-4 rounded-full" />
        <div className="finance-placeholder h-4 w-28 rounded-full" />
        <div className="finance-placeholder size-4 rounded-full" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[0, 1].map((column) => (
          <div key={column} className={card}>
            <div className="finance-placeholder h-3 w-16 rounded-full" />
            <div className="mx-auto my-6 grid aspect-square w-3/4 max-w-36 place-items-center rounded-full border-[10px] border-[#e8ebf0] dark:border-[#282b35] lg:max-w-44">
              <div className="finance-placeholder h-4 w-3/5 rounded-full" />
            </div>
            <div className="finance-placeholder h-3 w-4/5 rounded-full" />
          </div>
        ))}
      </div>
      <div className={card}>
        <div className="finance-placeholder h-4 w-28 rounded-full" />
        <div className="mt-5 flex items-center gap-3">
          <div className="finance-placeholder size-9 shrink-0 rounded-xl" />
          <div className="finance-placeholder h-3 w-2/5 rounded-full" />
          <div className="finance-placeholder ml-auto h-3 w-14 rounded-full" />
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-hidden lg:min-h-36">
        {[0, 1, 2, 3].map((tile) => (
          <div key={tile} className={`${card} flex min-h-24 flex-col justify-between gap-3`}>
            <div className="flex items-center gap-3">
              <div className="finance-placeholder size-9 shrink-0 rounded-xl" />
              <div className="finance-placeholder h-3 w-2/5 rounded-full" />
            </div>
            <div className="finance-placeholder h-2 w-full rounded-full" />
          </div>
        ))}
      </div>
    </FinanceSkeletonFrame>
  );
}

export function HistorySkeleton({ searchResults = false }: { searchResults?: boolean }) {
  return (
    <FinanceSkeletonFrame label="operationSearchLoading">
      <div className={`${card} space-y-3`}>
        <div className="finance-placeholder h-3 w-24 rounded-full" />
        <div className={`finance-placeholder rounded-full ${searchResults ? "h-3 w-20" : "h-8 w-32"}`} />
        {!searchResults && <div className="finance-placeholder h-3 w-3/5 rounded-full" />}
      </div>
      {!searchResults && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="finance-placeholder h-12 flex-1 rounded-2xl" />
            <div className="finance-placeholder h-12 w-20 rounded-2xl" />
          </div>
          <div className="finance-placeholder h-9 rounded-full" />
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:min-h-40">
        <div className="finance-placeholder mb-2 h-3 w-28 rounded-full" />
        <div className={`${card} flex min-h-0 flex-1 flex-col overflow-hidden px-3 py-1`}><OperationRowsSkeleton /></div>
      </div>
    </FinanceSkeletonFrame>
  );
}

export function SearchSkeleton() {
  return (
    <FinanceSkeletonFrame label="operationSearchLoading">
      <div className={`${card} space-y-3`}>
        <div className="finance-placeholder h-3 w-24 rounded-full" />
        <div className="finance-placeholder h-4 w-44 rounded-full" />
      </div>
      <div className="divide-y divide-gray-200 rounded-2xl border border-gray-200 bg-white px-4 dark:divide-white/10 dark:border-white/10 dark:bg-[#17191F] flex min-h-0 flex-1 flex-col overflow-hidden lg:min-h-56">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex min-h-12 flex-1 items-center justify-between gap-3">
            <div className="finance-placeholder h-3 w-20 rounded-full" />
            <div className="finance-placeholder h-3 w-28 rounded-full" />
          </div>
        ))}
      </div>
      <div className="finance-placeholder h-12 rounded-xl" />
    </FinanceSkeletonFrame>
  );
}

export function SettingsSkeleton() {
  return (
    <FinanceSkeletonFrame label="settingsLoading">
      <div className="finance-placeholder h-6 w-32 shrink-0 rounded-full" />
      <div className="grid flex-1 auto-rows-fr gap-3">
        {["w-36", "w-28", "w-24", "w-32", "w-28"].map((width, index) => (
          <div key={index} className={`${card} flex min-h-14 items-center justify-between gap-3`}>
            <div className={`finance-placeholder h-4 rounded-full ${width}`} />
            <div className="finance-placeholder size-3 rounded-full" />
          </div>
        ))}
      </div>
    </FinanceSkeletonFrame>
  );
}
