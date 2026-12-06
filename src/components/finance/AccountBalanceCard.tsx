"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { EyeIcon, EyeSlashIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
import { ForecastPopup } from "@/components/finance/ForecastPopup";
import { Odometer } from "@/components/finance/Odometer";
import { useDiscreet } from "@/hooks/useDiscreet";
import { AccountSelect } from "@/components/finance/AccountSelect";
import { AccountBalance } from "@/lib/finance/accountBalance";
import type { ForecastOperation } from "@/lib/finance/forecastView";
import type { MessageKey } from "@/lib/i18n/messages";

const shell = "rounded-[24px] border border-[#E6E8EE] bg-white px-5 py-3 dark:border-[#30323B] dark:bg-[#12141A]";
const muted = "text-[15px] leading-none text-[#6B7280] dark:text-[#A6ADBE]";
const line = "border-[#E6E8EE]/80 dark:border-[#353842]";

function tone(cents: number) {
  if (cents < 0) return "text-[#FF758F]";
  if (cents > 0) return "text-[#34D399]";
  return "text-[#111827] dark:text-[#F8F9FC]";
}

type ForecastDay = { date: string; label: string; cents: number };
type ForecastCharge = { date: string; label: string; dueLabel: string; amountCents: number; iconName?: string; color?: string };

export function AccountBalanceCard({
  balance,
  periodKind,
  forecastLabel,
  money,
  onEditOpening,
  variableCents = 0,
  variableRows = [],
  upcomingRows = [],
  collapsed = false,
  pinned = false,
  barRef,
  accounts,
  trough = null,
  today,
  periodEnd,
  locale,
  t,
}: {
  balance: AccountBalance;
  periodKind: "past" | "current" | "future";
  forecastLabel: string;
  money: (cents: number) => string;
  onEditOpening: () => void;
  variableCents?: number;
  variableRows?: { label: string; usualCents: number; spentCents: number; remainingCents: number }[];
  upcomingRows?: { label: string; hint: string; amountCents: number }[];
  collapsed?: boolean;
  pinned?: boolean;
  barRef?: Ref<HTMLDivElement>;
  accounts?: {
    items: { id: string; name: string }[];
    selectedId: string;
    defaultId: string;
    onSelect: (id: string) => void;
  } | null;
  trough?: {
    cents: number;
    days: ForecastDay[];
    charges: ForecastCharge[];
  } | null;
  today: string;
  periodEnd: string;
  locale: "fr" | "en";
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
}) {
  const [open, setOpen] = useState(false);
  const [chartOpen, setChartOpen] = useState(false);
  const [returnedShine, setReturnedShine] = useState(false);
  const wasCollapsed = useRef(collapsed);
  useEffect(() => {
    const was = wasCollapsed.current;
    wasCollapsed.current = collapsed;
    if (!was || collapsed) return;
    let timer = 0;
    const start = window.requestAnimationFrame(() => {
      setReturnedShine(true);
      timer = window.setTimeout(() => setReturnedShine(false), 1000);
    });
    return () => {
      window.cancelAnimationFrame(start);
      window.clearTimeout(timer);
    };
  }, [collapsed]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const { discreet, toggleDiscreet } = useDiscreet();
  const title = periodKind === "past" ? t("closingBalance") : periodKind === "future" ? t("futureForecast") : t("currentBalance");
  const showForecast = periodKind !== "past";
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
  }
  const glide = { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.7 };
  const forecastOperations: ForecastOperation[] = (trough?.charges ?? []).map((charge, index) => ({
    id: `${charge.date}-${charge.label}-${index}`,
    date: charge.date,
    label: charge.label,
    dueLabel: charge.dueLabel,
    amountCents: charge.amountCents,
    kind: "expense" as const,
    iconName: charge.iconName ?? charge.label,
    color: charge.color ?? "#6D4AFF",
  }));
  const calculationButton = !collapsed ? (
    <button type="button" onClick={() => setOpen(true)} aria-label={t("showCalculation")} aria-haspopup="dialog" className="-my-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#9299AC] hover:text-[#6B7280] dark:hover:text-[#F8F9FC]">
      <InformationCircleIcon className="h-6 w-6" />
    </button>
  ) : null;
  return (
    <>
    <div ref={barRef} className={pinned ? `sticky top-0 z-20 lg:col-span-2 ${collapsed ? "bg-[#F5F7FA] py-4 -mb-4 dark:bg-[#0B0C10]" : "pt-4"}` : "pt-4"} style={pinned ? { order: -1 } : undefined}>
    <section className={`relative overflow-hidden transition-[padding] duration-300 ease-out motion-reduce:transition-none ${shell} ${collapsed ? "balance-collapsing !px-4 !py-3" : ""} ${returnedShine ? "balance-shining" : ""}`}>
      <div className={collapsed ? "flex items-center gap-2" : undefined}>
        <div className={collapsed ? "contents" : "flex items-center gap-2"}>
          <motion.p layout="position" transition={glide} className={muted}>
            {pinned && !collapsed && periodKind === "current" ? t("availableToday") : title}
          </motion.p>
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
        <div className={collapsed ? "contents" : "mt-2 flex items-center gap-1"}>
          <motion.p layout="position" transition={glide} className={`font-bold leading-none tracking-tight transition-[font-size] duration-300 ease-out motion-reduce:transition-none ${balance.currentCents < 0 ? "text-[#FF758F]" : "text-[#111827] dark:text-[#F8F9FC]"} ${collapsed ? "text-[17px]" : "text-[42px]"}`}>
            <Odometer value={money(balance.currentCents)} />
          </motion.p>
          {calculationButton}
        </div>
        {collapsed && showForecast && (
          <span className="balance-forecast-slide ml-auto flex items-center gap-2">
            <svg aria-hidden="true" viewBox="0 0 28 12" className="h-2 w-4 shrink-0 text-[#A6ADBE]">
              <path d="M1 6h22M18 1.5 25.5 6 18 10.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className={`whitespace-nowrap text-[17px] font-bold leading-none tracking-tight ${tone(balance.forecastCents)}`}>{money(balance.forecastCents)}</p>
          </span>
        )}
      </div>
      <div className={`relative grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${collapsed ? "pointer-events-none grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"}`}>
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
          {trough ? (
            <button
              type="button"
              onClick={() => setChartOpen(true)}
              className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-left"
              aria-haspopup="dialog"
              tabIndex={collapsed ? -1 : undefined}
            >
              <span className="text-sm text-[#6B7280] dark:text-[#A6ADBE]">{forecastLabel}</span>
              <span className="ml-auto flex items-center gap-1.5">
                <span className={`whitespace-nowrap text-[17px] font-semibold leading-none tracking-tight ${tone(balance.forecastCents)}`}>
                  <Odometer value={money(balance.forecastCents)} />
                </span>
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-[#A2185C] dark:text-[#A78BFA]">
                  <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5">
                    <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </span>
            </button>
          ) : (
            <>
              <p className={`mt-3 ${muted}`}>{forecastLabel}</p>
              <p className={`mt-2 text-[32px] font-bold leading-none tracking-tight ${tone(balance.forecastCents)}`}>
                <Odometer value={money(balance.forecastCents)} />
              </p>
            </>
          )}
        </>
      )}
      </div>
      </div>
    </section>
    </div>
    {trough && (
      <ForecastPopup
        open={chartOpen}
        onClose={() => setChartOpen(false)}
        periodEnd={periodEnd}
        today={today}
        currentCents={balance.currentCents}
        days={trough.days}
        operations={forecastOperations}
        money={money}
        locale={locale}
        t={t}
      />
    )}
    {open && typeof document !== "undefined" && createPortal(
      <div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/30 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-lg sm:items-center" onClick={() => setOpen(false)}>
        <div role="dialog" aria-modal="true" aria-label={t("showCalculation")} className="flex max-h-[min(40rem,100%)] w-full max-w-md flex-col overflow-hidden rounded-[24px] border border-[#E6E8EE] bg-white px-5 py-4 dark:border-[#30323B] dark:bg-[#12141A]" onClick={(event) => event.stopPropagation()}>
          <div className="flex shrink-0 items-center justify-between gap-3">
            <p className="text-[17px] font-semibold text-[#111827] dark:text-[#F8F9FC]">{t("showCalculation")}</p>
            <button type="button" onClick={() => setOpen(false)} className="inline-flex h-11 shrink-0 items-center text-[15px] font-semibold text-[#A78BFA]">{t("close")}</button>
          </div>
          <div className={`mt-3 space-y-2.5 overflow-y-auto border-t pt-3 text-sm ${line}`}>
            {rows.map((row) => {
              const content = (
                <>
                  <span className="text-[#6B7280] dark:text-[#A6ADBE]">{row.label}</span>
                  <span className={`shrink-0 text-right tabular-nums ${row.cents < 0 ? "text-[#FF758F]" : "text-[#111827] dark:text-[#F8F9FC]"}`}>{money(row.cents)}</span>
                </>
              );
              const openingEditable = row.label === t("openingBalance") && accounts?.selectedId === accounts?.defaultId;
              const variableDetails = row.label === t("variableExpected") ? variableRows : [];
              const chargeDetails = row.label === t("upcomingRemaining") ? upcomingRows : [];
              return (
                <div key={row.label} className={variableDetails.length + chargeDetails.length > 0 ? "space-y-2" : undefined}>
                  {openingEditable ? (
                    <button type="button" onClick={onEditOpening} aria-label={t("editBalance")} className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
                      {content}
                    </button>
                  ) : (
                    <div className={`flex min-h-8 items-start justify-between gap-3 ${row.emphasize ? `border-t pt-2.5 ${line}` : ""}`}>
                      {content}
                    </div>
                  )}
                  {chargeDetails.map((detail) => (
                    <div key={detail.label} className="flex min-h-8 items-start justify-between gap-3 pl-3">
                      <span className="min-w-0">
                        <span className="block text-[#6B7280] dark:text-[#A6ADBE]">{detail.label}</span>
                        <span className="block text-[12px] text-[#9299AC]">{detail.hint}</span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums text-[#FF758F]">{money(-detail.amountCents)}</span>
                    </div>
                  ))}
                  {variableDetails.map((detail) => (
                    <div key={detail.label} className="flex min-h-8 items-start justify-between gap-3 pl-3">
                      <span className="min-w-0">
                        <span className="block text-[#6B7280] dark:text-[#A6ADBE]">{detail.label}</span>
                        <span className="block text-[12px] text-[#9299AC]">
                          {t("variableBreakdown", { usual: money(detail.usualCents), spent: money(detail.spentCents) })}
                        </span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums text-[#FF758F]">{money(-detail.remainingCents)}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>,
      document.body,
    )}
    </>
  );
}
