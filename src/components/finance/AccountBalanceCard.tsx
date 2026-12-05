"use client";

import { useState } from "react";
import { Odometer } from "@/components/finance/Odometer";
import { AccountBalance } from "@/lib/finance/accountBalance";

export function AccountBalanceCard({
  balance,
  periodKind,
  forecastLabel,
  money,
  onEditOpening,
  variableCents = 0,
  forecastNote,
  t,
}: {
  balance: AccountBalance;
  periodKind: "past" | "current" | "future";
  forecastLabel: string;
  money: (cents: number) => string;
  onEditOpening: () => void;
  variableCents?: number;
  forecastNote?: string | null;
  t: (key: "currentBalance" | "closingBalance" | "futureForecast" | "showCalculation" | "hideCalculation" | "openingBalance" | "incomeReceived" | "postedSpending" | "upcomingRemaining" | "forecastBalance" | "editBalance" | "variableExpected", values?: Record<string, string | number>) => string;
}) {
  const [open, setOpen] = useState(false);
  const title = periodKind === "past" ? t("closingBalance") : periodKind === "future" ? t("futureForecast") : t("currentBalance");
  const rows: { label: string; cents: number; emphasize?: boolean }[] = [
    { label: t("openingBalance"), cents: balance.openingCents },
    { label: t("incomeReceived"), cents: balance.incomeCents },
    { label: t("postedSpending"), cents: -balance.spentCents },
    { label: title, cents: balance.currentCents, emphasize: true },
  ];
  if (periodKind !== "past") {
    rows.push({ label: t("upcomingRemaining"), cents: -balance.upcomingCents });
    if (variableCents > 0) rows.push({ label: t("variableExpected"), cents: -variableCents });
    rows.push({ label: t("forecastBalance"), cents: balance.forecastCents, emphasize: true });
  }
  return (
    <section className="rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]">
      <p className="text-sm text-gray-500">{title}</p>
      <p className={`mt-1 text-[40px] font-bold leading-none tracking-tight ${balance.currentCents < 0 ? "text-[#FF8A9B]" : "text-gray-900 dark:text-white"}`}>
        <Odometer value={money(balance.currentCents)} />
      </p>
      <div className={`mt-4 flex items-end justify-between gap-3 ${periodKind === "past" ? "" : "border-t border-gray-200 pt-3 dark:border-white/10"}`}>
        {periodKind !== "past" && (
          <div className="min-w-0 flex-1">
            <p className="text-sm text-gray-500">{forecastLabel}</p>
            <p className={`mt-1 text-[28px] font-bold leading-none tracking-tight ${balance.forecastCents < 0 ? "text-[#FF8A9B]" : "text-[#34D399]"}`}>
              <Odometer value={money(balance.forecastCents)} />
            </p>
            {forecastNote && <p className="mt-2 text-[11px] leading-snug text-gray-400">{forecastNote}</p>}
          </div>
        )}
        <button type="button" onClick={() => setOpen((value) => !value)} className="inline-flex shrink-0 items-center gap-1.5 pb-1 text-sm leading-none text-gray-400" aria-expanded={open}>
          {open ? t("hideCalculation") : t("showCalculation")}
          <svg aria-hidden="true" viewBox="0 0 12 12" className={`h-3 w-3 ${open ? "" : "-rotate-90"}`}>
            <path d="M2.25 3.5 6 7.25 9.75 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      {open && (
        <div className="mt-3 space-y-2 border-t border-gray-200 pt-3 text-sm dark:border-white/10">
          {rows.map((row) => {
            const content = (
              <>
                <span className="text-gray-500">{row.label}</span>
                <span className={`shrink-0 text-right tabular-nums ${row.cents < 0 ? "text-[#FF8A9B]" : "text-gray-900 dark:text-white"}`}>{money(row.cents)}</span>
              </>
            );
            return row.label === t("openingBalance") ? (
              <button key={row.label} type="button" onClick={onEditOpening} aria-label={t("editBalance")} className="flex w-full items-start justify-between gap-3 text-left">
                {content}
              </button>
            ) : (
              <div key={row.label} className={`flex items-start justify-between gap-3 ${row.emphasize ? "border-t border-gray-200 pt-2 dark:border-white/10" : ""}`}>
                {content}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
