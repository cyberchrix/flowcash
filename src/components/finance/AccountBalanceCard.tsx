"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { EyeIcon, EyeSlashIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
import { Odometer } from "@/components/finance/Odometer";
import { useDiscreet } from "@/hooks/useDiscreet";
import { AccountSelect } from "@/components/finance/AccountSelect";
import { AccountBalance } from "@/lib/finance/accountBalance";

const shell = "rounded-[24px] border border-[#E6E8EE] bg-white px-5 py-3 dark:border-[#30323B] dark:bg-[#12141A]";
const muted = "text-[15px] leading-none text-[#6B7280] dark:text-[#A6ADBE]";
const line = "border-[#E6E8EE] dark:border-[#353842]";

function tone(cents: number) {
  if (cents < 0) return "text-[#FF758F]";
  if (cents > 0) return "text-[#34D399]";
  return "text-[#111827] dark:text-[#F8F9FC]";
}

type ForecastDay = { date: string; label: string; cents: number };
type ForecastCharge = { date: string; label: string; dueLabel: string; amountCents: number };

function mondayOf(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() - ((utc.getUTCDay() + 6) % 7));
  const monthNumber = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const dayNumber = String(utc.getUTCDate()).padStart(2, "0");
  return `${utc.getUTCFullYear()}-${monthNumber}-${dayNumber}`;
}

function weeksOf(days: ForecastDay[]) {
  const groups = new Map<string, ForecastDay[]>();
  for (const day of days) {
    const key = mondayOf(day.date);
    groups.set(key, [...(groups.get(key) ?? []), day]);
  }
  return [...groups.values()].map((group) => ({
    label: group.length === 1 ? group[0].label : `${group[0].label} – ${group[group.length - 1].label}`,
    cents: group[group.length - 1].cents,
  }));
}

function markedIndexes(points: { cents: number }[]) {
  if (points.length <= 3) return points.map((_, index) => index);
  const changes = points.flatMap((point, index) => index > 0 && index < points.length - 1 && point.cents !== points[index - 1].cents ? [index] : []);
  const middle = changes.length === 0 ? Math.floor((points.length - 1) / 2) : changes[Math.floor(changes.length / 2)];
  return [0, middle, points.length - 1];
}

function ForecastChart({ points, money }: { points: { label: string; cents: number }[]; money: (cents: number) => string }) {
  const [selected, setSelected] = useState<number | null>(null);
  const width = 320;
  const height = 200;
  const values = points.map((point) => point.cents);
  if (values.length === 0) return null;
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = Math.max(max - min, 1);
  const left = 8;
  const right = 12;
  const top = 22;
  const bottom = 28;
  const yOf = (cents: number) => top + (1 - (cents - min) / span) * (height - top - bottom);
  const coords = values.map((cents, index) => {
    const x = values.length === 1 ? width / 2 : left + (index / (values.length - 1)) * (width - left - right);
    return [x, yOf(cents)] as const;
  });
  const zeroY = yOf(0);
  const stroke = Math.min(...values) < 0 ? "#FF758F" : "#34D399";
  const shown = new Set(markedIndexes(points));
  const chosen = selected == null ? null : points[selected];
  return (
    <div>
    {chosen && <p className={`mb-1 text-center text-[15px] font-medium ${tone(chosen.cents)}`}>{chosen.label} · {money(chosen.cents)}</p>}
    <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full">
      <line x1={left} x2={width - right} y1={zeroY} y2={zeroY} stroke="#6B7280" strokeDasharray="4 4" strokeWidth="1" />
      <text x={left} y={zeroY - 6} fill="#A6ADBE" fontSize="11">{money(0)}</text>
      <polyline fill="none" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={coords.map(([x, y]) => `${x},${y}`).join(" ")} />
      {coords.map(([x, y], index) => (
        <g key={points[index].label + index}>
          <circle cx={x} cy={y} r={selected === index ? 5 : 3.5} fill={selected === index ? "#F8F9FC" : stroke} />
          <circle cx={x} cy={y} r="12" fill="transparent" className="cursor-pointer" onClick={() => setSelected(index)} role="button" aria-label={`${points[index].label} ${money(points[index].cents)}`} />
          {shown.has(index) && (
            <text
              x={index === 0 ? x + 8 : index === points.length - 1 ? x - 6 : x}
              y={index === 0 ? y + 4 : y - 24}
              textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}
              fill={selected === index ? "#F8F9FC" : "#A6ADBE"}
              fontSize="11"
            >
              {money(points[index].cents)}
            </text>
          )}
        </g>
      ))}
      {points.map((point, index) => {
        const shownDate = index === 0 || index === points.length - 1 || (points.length > 4 && index === Math.floor((points.length - 1) / 2));
        if (!shownDate) return null;
        return (
          <text key={point.label} x={coords[index][0]} y={height - 8} textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} fill="#A6ADBE" fontSize="11">{point.label}</text>
        );
      })}
    </svg>
    </div>
  );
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
  trough = null,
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
  trough?: {
    cents: number;
    days: ForecastDay[];
    charges: ForecastCharge[];
  } | null;
  t: (key: "currentBalance" | "closingBalance" | "futureForecast" | "showCalculation" | "openingBalance" | "incomeReceived" | "postedSpending" | "upcomingRemaining" | "forecastBalance" | "editBalance" | "variableExpected" | "showAmounts" | "hideAmounts" | "selectAccount" | "defaultAccount" | "accountName" | "byDate" | "byWeek" | "close", values?: Record<string, string | number>) => string;
}) {
  const [open, setOpen] = useState(false);
  const [chartOpen, setChartOpen] = useState(false);
  const [chartBy, setChartBy] = useState<"date" | "week">("date");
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
  useEffect(() => {
    if (!chartOpen && !open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setChartOpen(false);
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chartOpen, open]);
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
  const chartPoints = trough ? (chartBy === "week" ? weeksOf(trough.days) : trough.days) : [];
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
          {trough ? (
            <button type="button" onClick={() => setChartOpen(true)} className="mt-3 block w-full text-left" aria-haspopup="dialog">
              <span className={`block ${muted}`}>{forecastLabel}</span>
              <span className="mt-2 flex items-center gap-1.5">
                <span className={`text-[32px] font-bold leading-none tracking-tight ${tone(balance.forecastCents)}`}>
                  <Odometer value={money(balance.forecastCents)} />
                </span>
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F3F0FF] text-[#A78BFA] dark:bg-[#2A2438]">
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
    {chartOpen && trough && typeof document !== "undefined" && createPortal(
      <div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/30 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-lg sm:items-center" onClick={() => setChartOpen(false)}>
        <div role="dialog" aria-modal="true" aria-label={forecastLabel} className="flex max-h-[min(40rem,100%)] w-full max-w-md flex-col overflow-hidden rounded-[24px] border border-[#E6E8EE] bg-white px-5 py-4 dark:border-[#30323B] dark:bg-[#12141A]" onClick={(event) => event.stopPropagation()}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className={muted}>{forecastLabel}</p>
              <p className={`mt-2 text-[32px] font-bold leading-none tracking-tight ${tone(balance.forecastCents)}`}>{money(balance.forecastCents)}</p>
            </div>
            <button type="button" onClick={() => setChartOpen(false)} className="inline-flex h-11 shrink-0 items-center text-[15px] font-semibold text-[#A78BFA]">{t("close")}</button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {(["date", "week"] as const).map((mode) => (
              <button key={mode} type="button" onClick={() => setChartBy(mode)} aria-pressed={chartBy === mode} className={`min-h-11 rounded-full text-[15px] font-semibold ${chartBy === mode ? "bg-[#A78BFA] text-white" : "bg-[#F5F7FA] text-[#6B7280] dark:bg-[#1C1E26] dark:text-[#A6ADBE]"}`}>
                {t(mode === "date" ? "byDate" : "byWeek")}
              </button>
            ))}
          </div>
          {!discreet && <div className="mt-3"><ForecastChart key={chartBy} points={chartPoints} money={money} /></div>}
          {trough.charges.length > 0 && (
            <div className={`mt-2 min-h-0 flex-1 space-y-2.5 overflow-y-auto border-t pt-3 ${line}`}>
              {trough.charges.map((charge) => (
                <div key={`${charge.date}-${charge.label}`} className="flex items-start justify-between gap-3 text-sm">
                  <span className="min-w-0 text-[#111827] dark:text-[#F8F9FC]">{charge.label}<span className="ml-2 text-[#6B7280] dark:text-[#A6ADBE]">{charge.dueLabel}</span></span>
                  <span className="shrink-0 tabular-nums text-[#FF758F]">{money(-charge.amountCents)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>,
      document.body,
    )}
    {open && typeof document !== "undefined" && createPortal(
      <div className="fixed inset-0 z-[80] flex items-start justify-center bg-black/30 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur-lg sm:items-center" onClick={() => setOpen(false)}>
        <div role="dialog" aria-modal="true" aria-label={t("showCalculation")} className="w-full max-w-md rounded-[24px] border border-[#E6E8EE] bg-white px-5 py-4 dark:border-[#30323B] dark:bg-[#12141A]" onClick={(event) => event.stopPropagation()}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-[17px] font-semibold text-[#111827] dark:text-[#F8F9FC]">{t("showCalculation")}</p>
            <button type="button" onClick={() => setOpen(false)} className="inline-flex h-11 shrink-0 items-center text-[15px] font-semibold text-[#A78BFA]">{t("close")}</button>
          </div>
          <div className={`mt-3 space-y-2.5 border-t pt-3 text-sm ${line}`}>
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
      </div>,
      document.body,
    )}
    </>
  );
}
