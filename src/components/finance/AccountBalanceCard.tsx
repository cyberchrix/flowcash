"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { motion } from "framer-motion";
import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";
import { Odometer } from "@/components/finance/Odometer";
import { useDiscreet } from "@/hooks/useDiscreet";
import { AccountSelect } from "@/components/finance/AccountSelect";
import { AccountBalance, expectedChangeCents } from "@/lib/finance/accountBalance";

const shell = "rounded-[24px] border border-[#E6E8EE] bg-white px-5 py-3 dark:border-[#30323B] dark:bg-[#12141A]";
const muted = "text-[15px] leading-none text-[#6B7280] dark:text-[#A6ADBE]";
const line = "border-[#E6E8EE] dark:border-[#353842]";

function tone(cents: number) {
  if (cents < 0) return "text-[#FF758F]";
  if (cents > 0) return "text-[#34D399]";
  return "text-[#111827] dark:text-[#F8F9FC]";
}

export function AccountBalanceCard({
  balance,
  periodKind,
  forecastLabel,
  money,
  onEditOpening,
  variableCents = 0,
  collapsed = false,
  pinned = false,
  barRef,
  accounts,
  t,
}: {
  balance: AccountBalance;
  periodKind: "past" | "current" | "future";
  forecastLabel: string;
  money: (cents: number) => string;
  onEditOpening: () => void;
  variableCents?: number;
  collapsed?: boolean;
  pinned?: boolean;
  barRef?: Ref<HTMLDivElement>;
  accounts?: {
    items: { id: string; name: string }[];
    selectedId: string;
    defaultId: string;
    onSelect: (id: string) => void;
  } | null;
  t: (key: "currentBalance" | "closingBalance" | "futureForecast" | "showCalculation" | "hideCalculation" | "openingBalance" | "incomeReceived" | "postedSpending" | "upcomingRemaining" | "forecastBalance" | "editBalance" | "variableExpected" | "expectedChange" | "variableRemainingNote" | "showAmounts" | "hideAmounts" | "selectAccount" | "defaultAccount" | "accountName", values?: Record<string, string | number>) => string;
}) {
  const [open, setOpen] = useState(false);
  const [returnedShine, setReturnedShine] = useState(false);
  const wasCollapsed = useRef(collapsed);
  useEffect(() => {
    const was = wasCollapsed.current;
    wasCollapsed.current = collapsed;
    if (!was || collapsed) return;
    setReturnedShine(false);
    const start = window.requestAnimationFrame(() => setReturnedShine(true));
    const timer = window.setTimeout(() => setReturnedShine(false), 1000);
    return () => {
      window.cancelAnimationFrame(start);
      window.clearTimeout(timer);
    };
  }, [collapsed]);
  const { discreet, toggleDiscreet } = useDiscreet();
  const title = periodKind === "past" ? t("closingBalance") : periodKind === "future" ? t("futureForecast") : t("currentBalance");
  const change = expectedChangeCents(balance.currentCents, balance.forecastCents);
  const showForecast = periodKind !== "past";
  const showVariableNote = showForecast && variableCents > 0;
  const rows: { label: string; cents: number; emphasize?: boolean }[] = [
    { label: t("openingBalance"), cents: balance.openingCents },
    { label: t("incomeReceived"), cents: balance.incomeCents },
    { label: t("postedSpending"), cents: -balance.spentCents },
    { label: title, cents: balance.currentCents, emphasize: true },
  ];
  if (showForecast) {
    rows.push({ label: t("upcomingRemaining"), cents: -balance.upcomingCents });
    if (variableCents > 0) rows.push({ label: t("variableExpected"), cents: -variableCents });
    rows.push({ label: t("forecastBalance"), cents: balance.forecastCents, emphasize: true });
    rows.push({ label: t("expectedChange"), cents: change });
  }
  const glide = { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.7 };
  const calculationButton = (
    <button type="button" onClick={() => setOpen((value) => !value)} className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold leading-none text-[#A78BFA]" aria-expanded={open}>
      {open ? t("hideCalculation") : t("showCalculation")}
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5">
        <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
  return (
    <>
    <div ref={barRef} className={pinned ? `sticky top-0 z-20 lg:col-span-2 ${collapsed ? "bg-[#F5F7FA] py-4 -mb-4 dark:bg-[#0B0C10]" : "pt-4"}` : "pt-4"} style={pinned ? { order: -1 } : undefined}>
    <section className={`relative overflow-hidden transition-[padding] duration-300 ease-out motion-reduce:transition-none ${shell} ${collapsed ? "balance-collapsing !px-4 !py-3" : ""} ${returnedShine ? "balance-shining" : ""}`}>
      <div className={collapsed ? "flex items-center gap-2" : undefined}>
        <div className={collapsed ? "contents" : "flex items-center gap-2"}>
          <motion.p layout="position" transition={glide} className={muted}>{title}</motion.p>
          <button
            type="button"
            onClick={toggleDiscreet}
            aria-pressed={discreet}
            aria-label={discreet ? t("showAmounts") : t("hideAmounts")}
            className={`-my-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-[#9299AC] transition-opacity duration-200 hover:text-[#6B7280] dark:hover:text-[#F8F9FC] ${collapsed ? "pointer-events-none absolute h-0 w-0 overflow-hidden opacity-0" : ""}`}
            tabIndex={collapsed ? -1 : undefined}
          >
            {discreet ? <EyeSlashIcon className="h-[18px] w-[18px]" /> : <EyeIcon className="h-[18px] w-[18px]" />}
          </button>
        </div>
        <motion.p layout="position" transition={glide} className={`font-bold leading-none tracking-tight transition-[font-size,margin] duration-300 ease-out motion-reduce:transition-none ${balance.currentCents < 0 ? "text-[#FF758F]" : "text-[#111827] dark:text-[#F8F9FC]"} ${collapsed ? "text-[17px]" : "mt-2 text-[42px]"}`}>
          <Odometer value={money(balance.currentCents)} />
        </motion.p>
        {collapsed && showForecast && (
          <span className="balance-forecast-slide ml-auto flex items-center gap-2">
            <svg aria-hidden="true" viewBox="0 0 28 12" className="h-2 w-4 shrink-0 text-[#A6ADBE]">
              <path d="M1 6h22M18 1.5 25.5 6 18 10.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className={`whitespace-nowrap text-[17px] font-bold leading-none tracking-tight ${tone(balance.forecastCents)}`}>{money(balance.forecastCents)}</p>
          </span>
        )}
      </div>
      <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${collapsed ? "pointer-events-none grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"}`}>
      <div className="min-h-0 overflow-hidden">
      {accounts && (
        <div className="mb-3">
          <AccountSelect
            accounts={accounts.items}
            selectedId={accounts.selectedId}
            defaultId={accounts.defaultId}
            onSelect={accounts.onSelect}
            chooseLabel={t("selectAccount")}
            defaultLabel={t("defaultAccount")}
            fallbackName={t("accountName")}
          />
        </div>
      )}
      {showForecast && (
        <>
          <div className={`mt-3 border-t ${line}`} />
          <p className={`mt-3 ${muted}`}>{forecastLabel}</p>
          <p className={`mt-2 text-[32px] font-bold leading-none tracking-tight ${tone(balance.forecastCents)}`}>
            <Odometer value={money(balance.forecastCents)} />
          </p>
          <div className="mt-2 flex items-baseline justify-between gap-4">
            <span className="text-[15px] text-[#6B7280] dark:text-[#A6ADBE]">{t("expectedChange")}</span>
            <span className={`shrink-0 text-[15px] font-medium tabular-nums ${tone(change)}`}>{money(change)}</span>
          </div>
        </>
      )}
      {showVariableNote && (
        <>
          <div className={`mt-3 border-t ${line}`} />
          <p className="mt-2 text-[13px] leading-snug text-[#6B7280] dark:text-[#A6ADBE]">{t("variableRemainingNote")}</p>
        </>
      )}
      {!collapsed && !open && <div className="mt-2">{calculationButton}</div>}
      </div>
      </div>
    </section>
    </div>
    {open && (
      <div className={`mt-3 ${shell} ${pinned ? "lg:col-span-2" : ""}`} style={pinned ? { order: -1 } : undefined}>
        {calculationButton}
        <div className={`mt-1 space-y-2.5 border-t pt-3 text-sm ${line}`}>
          {rows.map((row) => {
            const content = (
              <>
                <span className="text-[#6B7280] dark:text-[#A6ADBE]">{row.label}</span>
                <span className={`shrink-0 text-right tabular-nums ${row.cents < 0 ? "text-[#FF758F]" : "text-[#111827] dark:text-[#F8F9FC]"}`}>{money(row.cents)}</span>
              </>
            );
            return row.label === t("openingBalance") && accounts?.selectedId === accounts?.defaultId ? (
              <button key={row.label} type="button" onClick={onEditOpening} aria-label={t("editBalance")} className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
                {content}
              </button>
            ) : (
              <div key={row.label} className={`flex min-h-8 items-start justify-between gap-3 ${row.emphasize ? `border-t pt-2.5 ${line}` : ""}`}>
                {content}
              </div>
            );
          })}
        </div>
      </div>
    )}
    </>
  );
}
