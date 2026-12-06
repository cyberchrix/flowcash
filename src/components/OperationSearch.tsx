"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { useAuth } from "@/hooks/useAuth";
import { useLocale } from "@/contexts/LocaleContext";
import { useDiscreet } from "@/hooks/useDiscreet";
import { formatDayMonth, formatMoney } from "@/lib/i18n/messages";
import { getTransactions, TransactionListItem } from "@/lib/supabase/transactions";
import { displayMerchant } from "@/lib/transactions/suggestCategory";
import { accountKey } from "@/lib/finance/accounts";
import { useAccountChoice } from "@/hooks/useAccountChoice";

const cache = new Map<string, TransactionListItem[]>();

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function OperationSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = useAuth();
  const { locale, t } = useLocale();
  const router = useRouter();
  useDiscreet();
  const { selectedId } = useAccountChoice();
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<TransactionListItem[] | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open || !user) return;
    const known = cache.get(user.id);
    if (known) {
      setRows(known);
      return;
    }
    let cancelled = false;
    getTransactions(user.id, {}).then((value) => {
      cache.set(user.id, value);
      if (!cancelled) setRows(value);
    }).catch(() => {
      if (!cancelled) setRows([]);
    });
    return () => {
      cancelled = true;
    };
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const needle = fold(query.trim());
  const matches = useMemo(() => {
    if (!needle || !rows) return [];
    return rows.filter((transaction) => {
      if (selectedId && accountKey(transaction.account_number, transaction.account_label) !== selectedId) return false;
      const amount = (Math.abs(Number(transaction.amount_cents)) / 100).toFixed(2);
      const haystack = fold([
        transaction.full_label,
        transaction.operation_label ?? "",
        transaction.normalized_merchant,
        transaction.bank_category ?? "",
        transaction.categories?.name ?? "",
        amount,
        amount.replace(".", ","),
      ].join(" "));
      return haystack.includes(needle);
    });
  }, [needle, rows, selectedId]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const mark = () => {
      const more = list.scrollHeight - list.scrollTop - list.clientHeight > 12;
      setMoreBelow((current) => current === more ? current : more);
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(list);
    list.addEventListener("scroll", mark, { passive: true });
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", mark);
    };
  }, [matches, open]);

  const showResults = () => {
    const term = query.trim();
    if (!term) return;
    onOpenChange(false);
    router.push(`/transactions?q=${encodeURIComponent(term)}`);
  };

  return (
    <>
      <button
        type="button"
        aria-label={t("searchTransactions")}
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#6B7280] hover:text-[#111827] dark:text-[#A6ADBE] dark:hover:text-white lg:hidden"
      >
        <MagnifyingGlassIcon className="h-5 w-5" />
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <>
          <button type="button" aria-label={t("close")} className="fixed inset-x-0 bottom-0 z-[60] bg-black/30 backdrop-blur-lg lg:hidden" style={{ top: "var(--availo-header)" }} onClick={() => onOpenChange(false)} />
          <div className="fixed inset-x-0 z-[70] px-4 lg:hidden" style={{ top: "var(--availo-header)" }}>
            <div className="mx-auto flex max-h-[min(24rem,calc(100dvh-var(--availo-header)-8.5rem-env(safe-area-inset-bottom)))] max-w-md flex-col overflow-hidden rounded-[24px] border border-[#E6E8EE] bg-white shadow-lg dark:border-[#30323B] dark:bg-[#17191F]">
              <form
                className="shrink-0"
                onSubmit={(event) => {
                  event.preventDefault();
                  showResults();
                }}
              >
                <input
                  ref={inputRef}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("searchTransactions")}
                  aria-label={t("searchTransactions")}
                  className="w-full bg-transparent px-4 py-3 text-base text-[#111827] outline-none placeholder:text-[#9299AC] dark:text-white"
                />
              </form>
              {needle && rows && (
                <>
                  <div className="relative">
                  <ul ref={listRef} className="max-h-[min(18rem,calc(100dvh-var(--availo-header)-8.5rem-env(safe-area-inset-bottom)-6rem))] overflow-y-auto border-t border-[#E6E8EE] dark:border-[#30323B]">
                    {matches.map((transaction) => {
                      const cents = Number(transaction.amount_cents);
                      const name = displayMerchant(transaction.full_label || transaction.normalized_merchant);
                      return (
                        <li key={transaction.id}>
                          <button type="button" onClick={showResults} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-[#111827] dark:text-white">{name}</span>
                              <span className="block truncate text-xs text-[#6B7280] dark:text-[#A6ADBE]">
                                {transaction.categories?.name ?? t("uncategorized")} · {formatDayMonth(transaction.transaction_date, locale)}
                              </span>
                            </span>
                            <span className={`shrink-0 text-sm font-semibold tabular-nums ${cents > 0 ? "text-[#34D399]" : cents < 0 ? "text-[#FF758F]" : "text-[#111827] dark:text-white"}`}>
                              {cents > 0 ? `+${formatMoney(cents, locale)}` : cents < 0 ? `−${formatMoney(Math.abs(cents), locale)}` : formatMoney(0, locale)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    {matches.length === 0 && <li className="px-4 py-3 text-sm text-[#6B7280] dark:text-[#A6ADBE]">{t("noSearchResults")}</li>}
                  </ul>
                  {moreBelow && (
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 flex h-12 items-end justify-center bg-gradient-to-t from-white to-transparent pb-1.5 dark:from-[#17191F]">
                      <span className="search-scroll-hint flex h-6 w-6 items-center justify-center rounded-full bg-[#A78BFA] text-white shadow-md">
                        <svg viewBox="0 0 20 20" className="h-4 w-4">
                          <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    </span>
                  )}
                  </div>
                  {matches.length > 0 && (
                    <button type="button" onClick={showResults} className="w-full shrink-0 border-t border-[#E6E8EE] px-4 py-3 text-left text-[15px] font-medium text-flow-primary dark:border-[#30323B]">
                      {t("seeAll")}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
