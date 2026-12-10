"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { ChevronDownIcon, ChevronRightIcon, EyeIcon, EyeSlashIcon, InformationCircleIcon, PresentationChartLineIcon } from "@heroicons/react/24/outline";
import { Odometer } from "@/components/finance/Odometer";
import { useDiscreet } from "@/hooks/useDiscreet";
import { AccountSelect } from "@/components/finance/AccountSelect";
import { useLocale } from "@/contexts/LocaleContext";
import { AccountBalance } from "@/lib/finance/accountBalance";
import type { PostedCharge } from "@/lib/finance/budget";
import { formatDayMonth, type MessageKey } from "@/lib/i18n/messages";

const shell = "rounded-[24px] border border-[#E6E8EE] bg-white px-5 py-3 dark:border-[#30323B] dark:bg-[#12141A]";
const muted = "text-[15px] leading-none text-[#6B7280] dark:text-[#A6ADBE]";
const line = "border-[#E6E8EE]/80 dark:border-[#353842]";

function tone(cents: number) {
  if (cents < 0) return "text-[#FF758F]";
  if (cents > 0) return "text-[#34D399]";
  return "text-[#111827] dark:text-[#F8F9FC]";
}

function balancePillTone(cents: number, discreet: boolean) {
  if (discreet || cents === 0) return "bg-black/25 text-white";
  return cents > 0 ? "bg-emerald-300/75 text-emerald-950" : "bg-red-300/75 text-red-950";
}

function CalculationGroup({ label, amount, children }: { label: string; amount?: string; children?: ReactNode }) {
  const content = (
    <>
      <span className="min-w-0 flex-1">{label}</span>
      {amount && <span className="shrink-0 text-right tabular-nums">{amount}</span>}
    </>
  );
  const row = "flex min-h-11 items-center gap-2 py-2 text-sm text-[#111827] dark:text-[#F8F9FC]";
  return children ? (
    <details className={`group border-t ${line}`}>
      <summary className={`${row} cursor-pointer list-none rounded-sm [&::-webkit-details-marker]:hidden`}>
        {content}
        <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-gray-500 group-open:rotate-180 dark:text-[#A6ADBE]" />
      </summary>
      <div className="space-y-2 pb-3 pl-3 pr-6 text-sm text-[#6B7280] dark:text-[#A6ADBE]">{children}</div>
    </details>
  ) : (
    <div className={`${row} border-t pr-6 ${line}`}>{content}</div>
  );
}

function CalculationLine({ label, amount, hint }: { label: string; amount: string; hint?: string }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="min-w-0">
        <span className="block">{label}</span>
        {hint && <span className="block text-xs">{hint}</span>}
      </span>
      <span className="shrink-0 text-right tabular-nums">{amount}</span>
    </div>
  );
}

export function AccountBalanceCard({
  balance,
  periodKind,
  forecastLabel,
  money,
  onEditOpening,
  onReconcileBankBalance,
  importedBalanceCents,
  variableCents = 0,
  variableRows = [],
  upcomingRows = [],
  paidCharges = [],
  collapsed = false,
  pinned = false,
  barRef,
  accounts,
  onOpenForecast,
  t,
}: {
  balance: AccountBalance;
  periodKind: "past" | "current" | "future";
  forecastLabel: string;
  money: (cents: number) => string;
  onEditOpening: () => void;
  onReconcileBankBalance?: () => void;
  importedBalanceCents?: number | null;
  variableCents?: number;
  variableRows?: { label: string; usualCents: number; spentCents: number; remainingCents: number; limitCents?: number | null }[];
  upcomingRows?: { label: string; hint: string; amountCents: number }[];
  paidCharges?: PostedCharge[];
  collapsed?: boolean;
  pinned?: boolean;
  barRef?: Ref<HTMLDivElement>;
  accounts?: {
    items: { id: string; name: string }[];
    selectedId: string;
    defaultId: string;
    onSelect: (id: string) => void;
  } | null;
  onOpenForecast?: () => void;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
}) {
  const [open, setOpen] = useState(false);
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
  const { locale } = useLocale();
  const title = periodKind === "past" ? t("closingBalance") : periodKind === "future" ? t("futureForecast") : t("currentBalance");
  const showForecast = periodKind !== "past";
  const calculationCents = showForecast ? balance.forecastCents : balance.currentCents;
  const highlighted = pinned && !collapsed;
  const actionTone = highlighted
    ? "bg-white/15 text-white hover:bg-white/25"
    : "text-[#9299AC] hover:text-[#6B7280] dark:hover:text-[#F8F9FC]";
  const forecastTone = tone(discreet ? 0 : balance.forecastCents);
  const balanceFill = balancePillTone(balance.currentCents, discreet);
  const forecastFill = balancePillTone(balance.forecastCents, discreet);
  const balanceTone = highlighted ? balanceFill
    : pinned ? (discreet || balance.currentCents >= 0 ? "text-white" : "text-rose-100")
      : balance.currentCents < 0 ? "text-[#FF758F]" : "text-[#111827] dark:text-[#F8F9FC]";
  const accountSelect = !pinned && accounts && (
    <AccountSelect
      disabled={collapsed}
      accounts={accounts.items}
      selectedId={accounts.selectedId}
      defaultId={accounts.defaultId}
      onSelect={accounts.onSelect}
      chooseLabel={t("selectAccount")}
      defaultLabel={t("defaultAccount")}
      fallbackName={t("accountName")}
    />
  );
  const glide = { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.7 };
  const calculationButton = !collapsed ? (
    <button type="button" onClick={() => setOpen(true)} aria-label={t("showCalculation")} aria-haspopup="dialog" className={`-my-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${actionTone}`}>
      <InformationCircleIcon className="h-6 w-6" />
    </button>
  ) : null;
  return (
    <>
    <div ref={barRef} className={pinned ? `sticky top-0 z-20 lg:col-span-2 ${collapsed ? "bg-[#F5F7FA] py-4 -mb-4 dark:bg-[#0B0C10]" : accounts ? "" : "pt-4"}` : "pt-4"} style={pinned ? { order: -1 } : undefined}>
    <section className={`relative overflow-hidden transition-[padding] duration-300 ease-out motion-reduce:transition-none ${shell} ${pinned ? "balance-highlight !border-0" : ""} ${collapsed ? "balance-collapsing !px-4 !py-3" : highlighted ? "!px-6 !py-4" : ""} ${returnedShine ? "balance-shining" : ""}`}>
      <div className={collapsed ? "flex items-center gap-2" : undefined}>
        <div className={collapsed ? "contents" : "flex items-center gap-2"}>
          <motion.p layout="position" transition={glide} className={highlighted ? "mr-auto text-xs font-semibold uppercase tracking-wide text-white" : pinned ? "text-sm leading-tight text-white" : muted}>
            {pinned && !collapsed && periodKind === "current" ? t("availableToday") : title}
          </motion.p>
          <button
            type="button"
            onClick={toggleDiscreet}
            aria-pressed={discreet}
            aria-label={discreet ? t("showAmounts") : t("hideAmounts")}
            className={`-my-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-opacity duration-200 ${actionTone} ${collapsed ? "pointer-events-none absolute h-0 w-0 overflow-hidden opacity-0" : ""}`}
            tabIndex={collapsed ? -1 : undefined}
          >
            {discreet ? <EyeSlashIcon className="h-[18px] w-[18px]" /> : <EyeIcon className="h-[18px] w-[18px]" />}
          </button>
          {highlighted && calculationButton}
        </div>
        <div className={collapsed ? "contents" : "mt-2 flex items-center gap-1"}>
          <motion.p layout="position" transition={glide} className={`font-bold leading-none tracking-tight transition-[font-size] duration-300 ease-out motion-reduce:transition-none ${highlighted ? "-ml-3 rounded-full py-2 pl-3 pr-4 text-[clamp(1.75rem,8vw,2.625rem)]" : collapsed ? "text-[17px]" : "text-[42px]"} ${balanceTone}`}>
            <Odometer value={money(balance.currentCents)} />
          </motion.p>
          {!highlighted && calculationButton}
        </div>
        {collapsed && showForecast && (
          <span className="balance-forecast-slide ml-auto flex items-center gap-2">
            <svg aria-hidden="true" viewBox="0 0 28 12" className={`h-2 w-4 shrink-0 ${pinned ? "text-white/85" : "text-[#A6ADBE]"}`}>
              <path d="M1 6h22M18 1.5 25.5 6 18 10.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className={`whitespace-nowrap text-[17px] font-bold leading-none tracking-tight ${pinned ? `rounded-full px-1.5 py-1 ${forecastFill}` : forecastTone}`}>
              {money(balance.forecastCents)}
            </p>
          </span>
        )}
      </div>
      <div className={`relative grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${collapsed ? "pointer-events-none grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"}`}>
      <div className={`min-h-0 min-w-0 overflow-hidden ${highlighted ? "-mx-4 px-4" : ""}`}>
      {accountSelect && <div className="mb-3">{accountSelect}</div>}
      {showForecast && (
        <>
          {!highlighted && <div className={`mt-3 border-t ${line}`} />}
          {onOpenForecast ? (
            <button
              type="button"
              onClick={onOpenForecast}
              className={`group flex min-h-11 w-full items-center justify-between gap-x-3 gap-y-1 rounded-xl py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 ${highlighted ? "focus-visible:outline-white" : "flex-wrap focus-visible:outline-[#A78BFA]"}`}
              aria-haspopup="dialog"
              tabIndex={collapsed ? -1 : undefined}
            >
              <span className="sr-only">{t("openForecast")}</span>
              <span className={`flex min-w-0 items-center gap-1.5 text-sm ${highlighted ? "font-medium leading-snug text-white" : "text-[#6B7280] dark:text-[#A6ADBE]"}`}>
                <PresentationChartLineIcon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 break-words group-hover:underline group-focus-visible:underline">{forecastLabel}</span>
              </span>
              <span className={`ml-auto flex shrink-0 items-center gap-1.5 ${highlighted ? `-mr-3 rounded-full px-3 py-2 group-hover:brightness-110 group-focus-visible:brightness-110 ${forecastFill}` : forecastTone}`}>
                <span className="whitespace-nowrap text-[17px] font-semibold leading-none tracking-tight">
                  <Odometer value={money(balance.forecastCents)} />
                </span>
                <ChevronRightIcon aria-hidden="true" className={`size-3.5 shrink-0 ${highlighted ? "" : "text-[#A2185C] dark:text-[#A78BFA]"}`} />
              </span>
            </button>
          ) : (
            <>
              <p className={`mt-3 ${highlighted ? "text-sm text-white" : muted}`}>{forecastLabel}</p>
              <p className={`mt-2 text-[32px] font-bold leading-none tracking-tight ${highlighted ? "text-right" : forecastTone}`}>
                <span className={highlighted ? `-mr-3 inline-flex rounded-full px-3 py-2 ${forecastFill}` : undefined}>
                  <Odometer value={money(balance.forecastCents)} />
                </span>
              </p>
            </>
          )}
        </>
      )}
      </div>
      </div>
    </section>
    </div>
    {open && typeof document !== "undefined" && createPortal(
      <div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/30 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-lg sm:items-center" onClick={() => setOpen(false)}>
        <div role="dialog" aria-modal="true" aria-label={t("showCalculation")} className="flex max-h-[min(40rem,100%)] w-full max-w-md flex-col overflow-hidden rounded-[24px] border border-[#E6E8EE] bg-white px-5 py-4 dark:border-[#30323B] dark:bg-[#12141A]" onClick={(event) => event.stopPropagation()}>
          <div className="flex shrink-0 items-center justify-between gap-3">
            <p className="text-[17px] font-semibold text-[#111827] dark:text-[#F8F9FC]">{t("showCalculation")}</p>
            <button type="button" onClick={() => setOpen(false)} className="inline-flex h-11 shrink-0 items-center text-[15px] font-semibold text-[#A78BFA]">{t("close")}</button>
          </div>
          <div className="mt-4 shrink-0 pb-4">
            <p className="text-sm text-[#6B7280] dark:text-[#A6ADBE]">{showForecast ? t("forecastBalance") : title}</p>
            <p className={`mt-1 text-[32px] font-semibold leading-tight tracking-tight tabular-nums sm:text-[40px] ${!discreet && calculationCents < 0 ? "text-[#A2185C] dark:text-[#FF8A9B]" : "text-[#111827] dark:text-[#F8F9FC]"}`}>
              {money(calculationCents)}
            </p>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <CalculationGroup
              label={periodKind === "current" ? t("availableToday") : t("balanceBreakdown")}
              amount={showForecast ? money(balance.currentCents) : undefined}
            >
              <button type="button" onClick={onEditOpening} aria-label={t("editBalance")} className="flex min-h-11 w-full items-center justify-between gap-2 text-left hover:underline">
                <span>{t(importedBalanceCents != null ? "importedBankBalance" : "openingBalance")}</span>
                <span className="shrink-0 text-right tabular-nums">{money(importedBalanceCents ?? balance.openingCents)}</span>
              </button>
              {importedBalanceCents == null ? (
                <>
                  <CalculationLine label={t("incomeReceived")} amount={money(balance.incomeCents)} />
                  <CalculationLine label={t("postedSpending")} amount={money(-balance.spentCents)} />
                </>
              ) : balance.currentCents !== importedBalanceCents && (
                <CalculationLine label={t("postedSinceBankBalance")} amount={money(balance.currentCents - importedBalanceCents)} />
              )}
            </CalculationGroup>
            {onReconcileBankBalance && (
              <button type="button" onClick={onReconcileBankBalance}
                className="min-h-11 pb-1 text-left text-sm font-medium text-violet-700 hover:underline dark:text-violet-300">
                {t("reconcileBankBalance")}
              </button>
            )}
            {paidCharges.length > 0 && (
              <CalculationGroup
                label={t("chargesAlreadyPaid")}
                amount={money(-paidCharges.reduce((sum, charge) => sum + charge.postedCents, 0))}
              >
                <p className="text-xs">{t("chargesAlreadyPaidHint")}</p>
                {paidCharges.map((charge, index) => (
                  <CalculationLine
                    key={`${charge.due}-${charge.label}-${index}`}
                    label={charge.label}
                    hint={formatDayMonth(charge.postedDate, locale)}
                    amount={money(-charge.postedCents)}
                  />
                ))}
              </CalculationGroup>
            )}
            {showForecast && (
              <>
                <CalculationGroup label={t("chargesToPay")} amount={money(-balance.upcomingCents)}>
                  {upcomingRows.length > 0 && upcomingRows.map((detail) => (
                    <CalculationLine key={detail.label} label={detail.label} hint={detail.hint} amount={money(-detail.amountCents)} />
                  ))}
                </CalculationGroup>
                {variableCents > 0 && (
                  <CalculationGroup label={t("estimatedVariableSpending")} amount={money(-variableCents)}>
                    {variableRows.length > 0 && variableRows.map((detail) => (
                      <CalculationLine
                        key={detail.label}
                        label={detail.label}
                        hint={detail.limitCents == null
                          ? t("variableBreakdown", { usual: money(detail.usualCents), spent: money(detail.spentCents) })
                          : t("variableBudgetBreakdown", { limit: money(detail.limitCents), usual: money(detail.usualCents), spent: money(detail.spentCents) })}
                        amount={money(-detail.remainingCents)}
                      />
                    ))}
                  </CalculationGroup>
                )}
              </>
            )}
          </div>
        </div>
      </div>,
      document.body,
    )}
    </>
  );
}
