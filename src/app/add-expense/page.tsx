"use client";

import { Header } from "@/components/Header";
import { BottomNav } from "@/components/BottomNav";
import { useLocale } from "@/contexts/LocaleContext";
import { useModal } from "@/contexts/ModalContext";

// Force dynamic rendering to avoid build-time errors
export const dynamic = 'force-dynamic';

export default function AddExpensePage() {
  const { t } = useLocale();
  const { openAddExpenseModal } = useModal();
  return (
    <>
      <div id="page-top-anchor" className="absolute top-0 left-0 w-1 h-1 opacity-0 pointer-events-none" aria-hidden="true" />
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-flowBg px-5 dark:bg-transparent lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none">
      <Header />

      <main className="min-h-0 flex-1 space-y-6 overflow-y-auto pt-[var(--availo-header)] pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:pb-4">
        <div className="rounded-[28px] bg-white dark:bg-white/2 border border-gray-200 dark:border-transparent px-6 py-5 backdrop-blur-xl">
          <h1 className="text-xs font-semibold text-gray-900 dark:text-white/50 uppercase">
            {t("scheduledExpenses")}
          </h1>
          <button type="button" onClick={openAddExpenseModal} aria-haspopup="dialog" className="mt-3 min-h-11 rounded-xl bg-[#6D4AFF] px-4 text-sm font-medium text-white">
            {t("addScheduledExpense")}
          </button>
        </div>
      </main>

      <BottomNav />
    </div>
    </>
  );
}

