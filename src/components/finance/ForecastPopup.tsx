"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowTrendingDownIcon,
  ArrowTrendingUpIcon,
  ArrowsRightLeftIcon,
  BanknotesIcon,
  CheckCircleIcon,
  CalculatorIcon,
  CalendarDaysIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExclamationTriangleIcon,
  WalletIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { CategoryIcon } from "@/components/finance/categoryIcon";
import { Odometer } from "@/components/finance/Odometer";
import { expectedChangeCents } from "@/lib/finance/accountBalance";
import { parseOpeningInput } from "@/lib/finance/openingBalance";
import type { VariableSpendingTrend } from "@/lib/finance/variableForecast";
import {
  applySimulations,
  clipForecastDays,
  forecastSpendingRoom,
  forecastStats,
  type ForecastDayPoint,
  type ForecastHorizon,
  type ForecastOperation,
  type SimulatedOperation,
} from "@/lib/finance/forecastView";
import { formatDayMonth, formatLongDayMonth, type MessageKey } from "@/lib/i18n/messages";
import { useDiscreet } from "@/hooks/useDiscreet";

const violet = "#A78BFA";
const showSpendingRoom = false;
const rose = "#FF758F";
const green = "#34D399";
const muted = "text-[13px] text-[#6B7280] dark:text-[#A6ADBE]";
const card = "rounded-[20px] border border-[#E6E8EE] bg-[#F8F9FC] dark:border-[#30323B] dark:bg-[#17191F]";

function tone(cents: number) {
  if (cents < 0) return "text-[#FF758F]";
  if (cents > 0) return "text-[#34D399]";
  return "text-[#111827] dark:text-[#F8F9FC]";
}

function mondayOf(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  utc.setUTCDate(utc.getUTCDate() - ((utc.getUTCDay() + 6) % 7));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, "0")}-${String(utc.getUTCDate()).padStart(2, "0")}`;
}

function weeksOf(days: ForecastDayPoint[]) {
  const groups = new Map<string, ForecastDayPoint[]>();
  for (const day of days) {
    const key = mondayOf(day.date);
    groups.set(key, [...(groups.get(key) ?? []), day]);
  }
  return [...groups.values()].map((group) => ({
    date: group[group.length - 1].date,
    label: group.length === 1 ? group[0].label : `${group[0].label} – ${group[group.length - 1].label}`,
    cents: group[group.length - 1].cents,
  }));
}

function chartLabelX(x: number, label: string, left: number, right: number) {
  const width = label.length * 7;
  return Math.max(left, Math.min(x - width / 2, right - width));
}

function ForecastChart({
  points,
  referencePoints,
  selectedDate,
  onSelect,
  money,
  opsByDate,
  t,
}: {
  points: ForecastDayPoint[];
  referencePoints: ForecastDayPoint[] | null;
  selectedDate: string | null;
  onSelect: (date: string) => void;
  money: (cents: number) => string;
  opsByDate: Map<string, ForecastOperation[]>;
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
}) {
  const chartId = useId();
  const revealId = `${chartId}-reveal`;
  const revealClip = `url(#${revealId})`;
  const fillId = `${chartId}-fill`;
  const width = 360;
  const height = 200;
  const values = points.map((point) => point.cents);
  if (values.length === 0) return null;
  const referenceValues = referencePoints?.map((point) => point.cents) ?? [];
  const min = Math.min(0, ...values, ...referenceValues);
  const max = Math.max(0, ...values, ...referenceValues);
  const span = Math.max(max - min, 1);
  const maxLabel = money(max);
  const minLabel = money(min);
  const left = Math.max(36, Math.max(maxLabel.length, minLabel.length) * 6 + 12);
  const right = 12;
  const top = 28;
  const bottom = 28;
  const yOf = (cents: number) => top + (1 - (cents - min) / span) * (height - top - bottom);
  const coords = values.map((cents, index) => {
    const x = values.length === 1 ? width / 2 : left + (index / (values.length - 1)) * (width - left - right);
    return [x, yOf(cents)] as const;
  });
  const zeroY = yOf(0);
  const selected = selectedDate == null ? -1 : points.findIndex((point) => point.date === selectedDate);
  const marks = new Set(
    points.length <= 3
      ? points.map((_, index) => index)
      : [0, Math.floor((points.length - 1) / 2), points.length - 1].concat(
          points.flatMap((point, index) => (index > 0 && point.cents < 0 && points[index - 1].cents >= 0 ? [index] : [])),
        ),
  );
  const labelIndices = [...new Set([0, points.length - 1, ...marks])];
  const amountLabels: { index: number; x: number; y: number; width: number; text: string }[] = [];
  const dateLabels: { index: number; x: number; width: number; text: string }[] = [];
  for (const index of labelIndices) {
    const [pointX, pointY] = coords[index];
    const amount = money(points[index].cents);
    const x = chartLabelX(pointX, amount, left + 4, width - 2);
    const amountWidth = amount.length * 7;
    const y = [pointY - 12, pointY + 16, pointY - 28, pointY + 32].find((candidate) =>
      candidate >= 12 && candidate <= height - bottom + 7 &&
      amountLabels.every((label) =>
        Math.abs(candidate - label.y) >= 16 || x + amountWidth + 4 <= label.x || label.x + label.width + 4 <= x
      )
    );
    if (y !== undefined) amountLabels.push({ index, x, y, width: amountWidth, text: amount });

    const date = points[index].label;
    const dateX = chartLabelX(pointX, date, left, width - 2);
    const dateWidth = date.length * 7;
    if (dateLabels.every((label) => dateX + dateWidth + 4 <= label.x || label.x + label.width + 4 <= dateX)) {
      dateLabels.push({ index, x: dateX, width: dateWidth, text: date });
    }
  }
  const area = `M ${coords[0][0]} ${zeroY} ${coords.map(([x, y]) => `L ${x} ${y}`).join(" ")} L ${coords[coords.length - 1][0]} ${zeroY} Z`;
  const chosen = selected >= 0 ? points[selected] : null;
  const referenceChosen = referencePoints?.[selected];
  const dayOps = chosen ? opsByDate.get(chosen.date) ?? [] : [];
  const spend = dayOps.filter((op) => op.kind === "expense").reduce((sum, op) => sum + op.amountCents, 0);
  const income = dayOps.filter((op) => op.kind === "income").reduce((sum, op) => sum + op.amountCents, 0);
  const strokeSegments: { color: string; points: string }[] = [];
  for (let index = 0; index < coords.length - 1; index += 1) {
    const [x0, y0] = coords[index];
    const [x1, y1] = coords[index + 1];
    const c0 = values[index];
    const c1 = values[index + 1];
    if ((c0 >= 0 && c1 >= 0) || (c0 < 0 && c1 < 0)) {
      strokeSegments.push({ color: c0 < 0 || c1 < 0 ? rose : green, points: `${x0},${y0} ${x1},${y1}` });
      continue;
    }
    const ratio = Math.abs(c0) / (Math.abs(c0) + Math.abs(c1));
    const crossX = x0 + (x1 - x0) * ratio;
    strokeSegments.push({ color: c0 < 0 ? rose : green, points: `${x0},${y0} ${crossX},${zeroY}` });
    strokeSegments.push({ color: c1 < 0 ? rose : green, points: `${crossX},${zeroY} ${x1},${y1}` });
  }

  return (
    <div>
      {referencePoints && (
        <div className={`mb-2 flex flex-wrap justify-center gap-x-4 gap-y-1 ${muted}`}>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="w-5 border-t-2 border-dashed border-[#5935D6] dark:border-[#C4B5FD]" />
            {t("forecastWithoutSimulation")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-5 rounded-full bg-gradient-to-r from-[#34D399] to-[#FF758F]" />
            {t("forecastWithSimulation")}
          </span>
        </div>
      )}
      {chosen && (
        <div className="mb-2 rounded-2xl border border-[#E6E8EE] bg-white px-3 py-2 text-center dark:border-[#30323B] dark:bg-[#12141A]">
          <p className={`text-[15px] font-semibold ${tone(chosen.cents)}`}>
            {chosen.label} · {referenceChosen && `${t("forecastWithSimulation")} · `}{money(chosen.cents)}
          </p>
          {referenceChosen && (
            <p className={muted}>{t("forecastWithoutSimulation")} · {money(referenceChosen.cents)}</p>
          )}
          {(spend > 0 || income > 0) && (
            <p className="mt-0.5 text-[12px] text-[#9299AC]">
              {spend > 0 ? t("forecastSpendDay", { amount: money(spend) }) : null}
              {spend > 0 && income > 0 ? " · " : null}
              {income > 0 ? t("forecastIncomeDay", { amount: money(income) }) : null}
            </p>
          )}
        </div>
      )}
      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full touch-pan-y">
        <defs>
          <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={Math.min(...values) < 0 ? rose : green} stopOpacity="0.22" />
            <stop offset="100%" stopColor={Math.min(...values) < 0 ? rose : green} stopOpacity="0" />
          </linearGradient>
          <clipPath id={revealId}>
            <rect width={width} height={height} className="forecast-curve-reveal" />
          </clipPath>
        </defs>
        <path d={area} fill={`url(#${fillId})`} clipPath={revealClip} />
        <line x1={left} x2={width - right} y1={zeroY} y2={zeroY} stroke="#6B7280" strokeDasharray="4 4" strokeWidth="1" />
        {referencePoints && (
          <g aria-hidden="true" pointerEvents="none" clipPath={revealClip} className="stroke-[#5935D6] dark:stroke-[#C4B5FD]">
            <polyline
              fill="none"
              strokeWidth="1.75"
              strokeDasharray="5 4"
              strokeLinejoin="round"
              points={referenceValues.map((cents, index) => `${coords[index][0]},${yOf(cents)}`).join(" ")}
            />
            {(referenceChosen || referenceValues.length === 1) && (
              <circle
                cx={coords[Math.max(selected, 0)][0]}
                cy={yOf(referenceChosen?.cents ?? referenceValues[0])}
                r="3"
                className="fill-[#F8F9FC] dark:fill-[#17191F]"
              />
            )}
          </g>
        )}
        {strokeSegments.map((segment, index) => (
          <polyline
            key={`s-${index}`}
            clipPath={revealClip}
            fill="none"
            stroke={segment.color}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={segment.points}
          />
        ))}
        {coords.map(([x, y], index) => (
          <g key={points[index].date}>
            <circle
              cx={x}
              cy={y}
              r={selected === index ? 5.5 : marks.has(index) ? 3.5 : 0}
              clipPath={revealClip}
              fill={selected === index ? "#F8F9FC" : points[index].cents < 0 ? rose : green}
            />
            <circle
              cx={x}
              cy={y}
              r="14"
              fill="transparent"
              className="cursor-pointer"
              onPointerDown={() => onSelect(points[index].date)}
              role="button"
              aria-label={`${points[index].label} ${money(points[index].cents)}`}
            />
          </g>
        ))}
        <g pointerEvents="none">
          <text x={left - 8} y={top + 4} textAnchor="end" className="fill-gray-600 dark:fill-[#A6ADBE]" fontSize="10">{maxLabel}</text>
          <text x={left - 8} y={height - bottom + 4} textAnchor="end" className="fill-gray-600 dark:fill-[#A6ADBE]" fontSize="10">{minLabel}</text>
          {amountLabels.map(({ index, x, y, text }) => (
            <text
              key={points[index].date}
              x={x}
              y={y}
              className={`stroke-[#F8F9FC] dark:stroke-[#17191F] ${points[index].cents < 0 ? "fill-[#A2185C] dark:fill-[#FF758F]" : "fill-emerald-700 dark:fill-[#34D399]"}`}
              paintOrder="stroke"
              strokeWidth="3"
              strokeLinejoin="round"
              fontSize="11"
              fontWeight="600"
            >
              {text}
            </text>
          ))}
        </g>
        <g pointerEvents="none">
          {dateLabels.map(({ index, x, text }) => (
            <text key={points[index].date} x={x} y={height - 6} fill="#A6ADBE" fontSize="10">
              {text}
            </text>
          ))}
        </g>
      </svg>
    </div>
  );
}

export function ForecastPopup({
  open,
  onClose,
  periodEnd,
  estimatedPayday,
  today,
  currentCents,
  days,
  operations,
  variableCents,
  variableRows,
  variableTrend,
  money,
  locale,
  t,
}: {
  open: boolean;
  onClose: () => void;
  periodEnd: string;
  estimatedPayday?: string;
  today: string;
  currentCents: number;
  days: ForecastDayPoint[];
  operations: ForecastOperation[];
  variableCents: number;
  variableRows: { label: string; remainingCents: number }[];
  variableTrend?: VariableSpendingTrend | null;
  money: (cents: number) => string;
  locale: "fr" | "en";
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
}) {
  const { discreet } = useDiscreet();
  const [chartBy, setChartBy] = useState<"date" | "week">("date");
  const [horizon, setHorizon] = useState<ForecastHorizon>("period");
  const [opsTab, setOpsTab] = useState<"charges" | "income" | "all">("charges");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [simulations, setSimulations] = useState<SimulatedOperation[]>([]);
  const [simOpen, setSimOpen] = useState(false);
  const [simKind, setSimKind] = useState<"expense" | "income">("expense");
  const [simAmount, setSimAmount] = useState("");
  const [simDate, setSimDate] = useState(today);
  const [simLabel, setSimLabel] = useState("");
  const [simulationAdded, setSimulationAdded] = useState<{ id: string; kind: SimulatedOperation["kind"] } | null>(null);
  const [simulationError, setSimulationError] = useState<"simulationInvalidAmount" | "simulationInvalidDate" | null>(null);
  const chartRef = useRef<HTMLElement>(null);
  const dismissSwipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const [horizonOpen, setHorizonOpen] = useState(false);
  const [minimumBalance, setMinimumBalance] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");

  const resetLocalState = () => {
    setSimulations([]);
    setSimOpen(false);
    setSimulationAdded(null);
    setSimulationError(null);
    setSelectedDate(null);
    setHorizon("period");
    setHorizonOpen(false);
    setOpsTab("charges");
    setOpenGroups({});
  };

  const close = () => {
    dismissSwipe.current = null;
    resetLocalState();
    onClose();
  };

  const selectDate = (date: string) => {
    setSelectedDate(date);
    setOpenGroups((current) => ({ ...current, [date]: true }));
    setOpsTab("all");
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (simOpen) {
        setSimulationError(null);
        setSimOpen(false);
        return;
      }
      resetLocalState();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, simOpen, onClose]);

  useEffect(() => {
    if (!open || !simulationAdded) return;
    const frame = requestAnimationFrame(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      chart.focus({ preventScroll: true });
      chart.scrollIntoView({ block: "start", behavior: reducedMotion ? "instant" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, simulationAdded]);

  const clipped = useMemo(() => clipForecastDays(days, today, horizon, periodEnd), [days, today, horizon, periodEnd]);
  const path = useMemo(() => applySimulations(clipped, simulations), [clipped, simulations]);
  const stats = useMemo(() => forecastStats(path), [path]);
  const spendingDate = purchaseDate >= today && purchaseDate <= periodEnd ? purchaseDate : today;
  let minimumCents: number | null;
  try {
    minimumCents = parseOpeningInput(minimumBalance) ?? 0;
  } catch {
    minimumCents = null;
  }
  const minimumValid = minimumCents !== null && minimumCents >= 0 && Number.isSafeInteger(minimumCents);
  const periodDays = days.filter((day) => day.date >= today && day.date <= periodEnd);
  const periodSimulations = simulations.filter((simulation) => simulation.date >= today && simulation.date <= periodEnd);
  const spendingRoom = showSpendingRoom && open && !discreet && minimumCents !== null && minimumValid
    ? forecastSpendingRoom(applySimulations(periodDays, periodSimulations), spendingDate, minimumCents)
    : null;
  const chartPoints = chartBy === "week" ? weeksOf(path) : path;
  const referencePoints = simulations.length > 0
    ? chartBy === "week" ? weeksOf(clipped) : clipped
    : null;
  const variation = expectedChangeCents(currentCents, stats.forecastCents);

  const simOps = useMemo<ForecastOperation[]>(
    () =>
      simulations.map((sim) => ({
        id: sim.id,
        date: sim.date,
        label: sim.label || (sim.kind === "income" ? t("simulationIncome") : t("simulationExpense")),
        dueLabel: formatDayMonth(sim.date, locale),
        amountCents: sim.amountCents,
        kind: sim.kind,
        iconName: sim.kind === "income" ? "Salary" : "Other",
        color: sim.kind === "income" ? green : violet,
        simulated: true,
      })),
    [simulations, locale, t],
  );

  const allOps = useMemo(() => {
    const end = path.at(-1)?.date ?? periodEnd;
    return [...operations, ...simOps]
      .filter((op) => op.date >= today && op.date <= end)
      .sort((left, right) => left.date.localeCompare(right.date) || left.label.localeCompare(right.label));
  }, [operations, simOps, today, path, periodEnd]);

  const charges = allOps.filter((op) => op.kind === "expense");
  const incomes = allOps.filter((op) => op.kind === "income");
  const visible = opsTab === "charges" ? charges : opsTab === "income" ? incomes : allOps;
  const opsByDate = useMemo(() => {
    const map = new Map<string, ForecastOperation[]>();
    for (const op of allOps) map.set(op.date, [...(map.get(op.date) ?? []), op]);
    return map;
  }, [allOps]);

  const groups = useMemo(() => {
    const map = new Map<string, ForecastOperation[]>();
    for (const op of visible) map.set(op.date, [...(map.get(op.date) ?? []), op]);
    return [...map.entries()].map(([date, items]) => ({
      date,
      label: formatDayMonth(date, locale),
      net: items.reduce((sum, op) => sum + (op.kind === "income" ? op.amountCents : -op.amountCents), 0),
      items,
    }));
  }, [visible, locale]);

  const chargeTotal = charges.reduce((sum, op) => sum + op.amountCents, 0);

  const addSimulation = () => {
    const cents = Math.round(Number(simAmount.replace(",", ".")) * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      setSimulationError("simulationInvalidAmount");
      return;
    }
    const simulationHorizon = clipped.some((day) => day.date === simDate)
      ? horizon
      : (["period", "7", "30", "60", "90"] as const).find((candidate) =>
        clipForecastDays(days, today, candidate, periodEnd).some((day) => day.date === simDate)
      );
    if (simDate < today || !simulationHorizon) {
      setSimulationError("simulationInvalidDate");
      return;
    }
    const simulation = {
      id: `sim-${Date.now()}-${simulations.length}`,
      date: simDate,
      label: simLabel.trim(),
      amountCents: cents,
      kind: simKind,
    };
    setHorizon(simulationHorizon);
    setSimulations((list) => [...list, simulation]);
    setSimulationAdded({ id: simulation.id, kind: simulation.kind });
    setSimulationError(null);
    setSimAmount("");
    setSimLabel("");
    setSimOpen(false);
  };

  if (!open || typeof document === "undefined") return null;

  const horizonLabel = horizon === "period" ? t("horizonPeriod") : t("horizonDays", { count: horizon });
  const variableDailyAverage = days.length > 0 ? variableCents / days.length : 0;
  const trendDelta = variableTrend ? variableTrend.actualCents - variableTrend.expectedCents : 0;
  const TrendIcon = trendDelta > 0 ? ArrowTrendingUpIcon : ArrowTrendingDownIcon;
  const trendTone = trendDelta > 0
    ? "text-[#A2185C] dark:text-[#FF8A9B]"
    : trendDelta < 0 ? "text-emerald-700 dark:text-[#34D399]" : "text-gray-900 dark:text-white";

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 px-0 pb-0 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur-lg sm:items-center sm:px-4 sm:pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("forecastTitle")}
        className="flex max-h-[min(52rem,100%)] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border border-[#E6E8EE] bg-[#F5F7FA] dark:border-[#30323B] dark:bg-[#0B0C10] sm:rounded-[28px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="relative flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-5 max-sm:touch-none sm:pt-4"
          onPointerDown={(event) => {
            if (event.pointerType !== "touch" || !event.isPrimary || event.target instanceof Element && event.target.closest("button")) return;
            dismissSwipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          }}
          onPointerUp={(event) => {
            const start = dismissSwipe.current;
            if (!start || start.id !== event.pointerId) return;
            dismissSwipe.current = null;
            const dy = event.clientY - start.y;
            if (dy >= 60 && dy > Math.abs(event.clientX - start.x)) close();
          }}
          onPointerCancel={(event) => {
            if (dismissSwipe.current?.id === event.pointerId) dismissSwipe.current = null;
          }}
        >
          <span aria-hidden="true" className="pointer-events-none absolute top-2 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-gray-300 dark:bg-gray-600 sm:hidden" />
          <div className="flex min-w-0 items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- brand mark asset already optimized as SVG */}
            <img src="/availo-mark.svg" alt="" className="mt-1 h-6 w-auto" />
            <div className="min-w-0">
              <p className="text-[17px] font-semibold text-[#111827] dark:text-[#F8F9FC]">{t("forecastTitle")}</p>
              <p className={muted}>{t("forecastSubtitle")}</p>
            </div>
          </div>
          <button type="button" onClick={close} aria-label={t("close")} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#6B7280] dark:bg-[#17191F] dark:text-[#A6ADBE]">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
          <section className="rounded-[20px] border border-[#E6E8EE] bg-white px-4 py-3 dark:border-[#30323B] dark:bg-[#12141A]">
            <p className={muted}>{t("projectedOn", { date: formatLongDayMonth(path.at(-1)?.date ?? periodEnd, locale) })}</p>
            {estimatedPayday && <p className={muted}>{t("accountPaydayEstimated", { date: formatLongDayMonth(estimatedPayday, locale) })}</p>}
            <p className={`mt-1.5 text-[28px] font-bold leading-none tracking-tight ${tone(stats.forecastCents)}`}>
              {discreet ? "••••" : <Odometer value={money(stats.forecastCents)} />}
            </p>
            {stats.firstNegativeDate ? (
              <p className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-[#FF758F]">
                <ExclamationTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                {t("overdrawnFrom", { date: formatDayMonth(stats.firstNegativeDate, locale) })}
              </p>
            ) : (
              <p className="mt-1.5 text-[12px] font-medium text-[#34D399]">{t("balanceSafe")}</p>
            )}
          </section>

          <div className="grid grid-cols-3 gap-2">
            {[
              { label: t("currentBalance"), cents: currentCents, icon: WalletIcon, hint: null as string | null },
              { label: t("expectedChange"), cents: variation, icon: ArrowsRightLeftIcon, hint: null },
              { label: t("lowestBalance"), cents: stats.lowCents, icon: ArrowTrendingDownIcon, hint: stats.lowDate ? t("onDate", { date: formatDayMonth(stats.lowDate, locale) }) : null },
            ].map((item) => (
              <div key={item.label} className={`${card} px-3 py-3`}>
                <item.icon className="h-4 w-4 text-[#A78BFA]" />
                <p className="mt-2 text-[11px] leading-tight text-[#6B7280] dark:text-[#A6ADBE]">{item.label}</p>
                <p className={`mt-1 text-[15px] font-bold tabular-nums leading-none ${tone(item.cents)}`}>{discreet ? "••••" : money(item.cents)}</p>
                {item.hint && <p className="mt-1 text-[10px] text-[#9299AC]">{item.hint}</p>}
              </div>
            ))}
          </div>

          {showSpendingRoom && !discreet && periodDays.length > 0 && (
            <section className={`${card} px-4 py-3`}>
              <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F8F9FC]">{t("forecastSpendingRoomTitle")}</h3>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className={`min-w-0 ${muted}`}>
                  <span className="block">{t("forecastMinimumBalance")}</span>
                  <input value={minimumBalance} onChange={(event) => setMinimumBalance(event.currentTarget.value)}
                    inputMode="decimal" placeholder="0" aria-invalid={!minimumValid}
                    className="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[#E6E8EE] bg-white px-2 text-base tabular-nums text-[#111827] dark:border-[#30323B] dark:bg-[#12141A] dark:text-white" />
                </label>
                <label className={`min-w-0 ${muted}`}>
                  <span className="block">{t("forecastPurchaseDate")}</span>
                  <input type="date" min={today} max={periodEnd} value={spendingDate} onChange={(event) => setPurchaseDate(event.currentTarget.value)}
                    className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[#E6E8EE] bg-white px-2 text-base text-[#111827] [color-scheme:light] dark:border-[#30323B] dark:bg-[#12141A] dark:text-white dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:ml-0" />
                </label>
              </div>
              <div className="mt-3" aria-live="polite">
                {!minimumValid && <p className="text-sm text-[#A2185C] dark:text-[#FF8A9B]">{t("forecastMinimumInvalid")}</p>}
                {spendingRoom && (
                  <>
                    <p className={`text-lg font-semibold tabular-nums ${spendingRoom.shortfallCents > 0 ? "text-[#A2185C] dark:text-[#FF8A9B]" : "text-[#111827] dark:text-[#F8F9FC]"}`}>
                      {spendingRoom.shortfallCents > 0
                        ? t("forecastSpendingShortfall", { amount: money(spendingRoom.shortfallCents), date: formatDayMonth(spendingRoom.lowDate, locale) })
                        : t("forecastSpendingAvailable", { amount: money(spendingRoom.availableCents) })}
                    </p>
                    <p className={`mt-1 ${muted}`}>{t(periodSimulations.length ? "forecastRoomEstimateWithSimulations" : "forecastRoomEstimate")}</p>
                  </>
                )}
              </div>
              {spendingRoom && (
                <button type="button" onClick={() => {
                  setSimKind("expense");
                  setSimAmount("");
                  setSimDate(spendingDate);
                  setSimLabel("");
                  setSimOpen(true);
                }} className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-[#5935D6] hover:underline dark:text-[#C4B5FD]">
                  <CalculatorIcon aria-hidden="true" className="size-4" />
                  {t("forecastSimulatePurchase")}
                </button>
              )}
            </section>
          )}

          <section ref={chartRef} tabIndex={-1} aria-label={t("forecastTitle")} className={`${card} px-4 py-3`}>
            <div role="status" aria-atomic="true">
              {simulationAdded && (
                <div className="mb-3 flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-100">
                  <CheckCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <div>
                    <p className="font-semibold">{t(simulationAdded.kind === "income" ? "simulationIncomeAdded" : "simulationExpenseAdded")}</p>
                    <p className="tabular-nums">{t("simulationUpdatedBalance", { amount: discreet ? "••••" : money(stats.forecastCents) })}</p>
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-full bg-[#EEF0F5] p-1 dark:bg-[#12141A]">
                {(["date", "week"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setChartBy(mode)}
                    aria-pressed={chartBy === mode}
                    className={`min-h-9 rounded-full px-3 text-[13px] font-semibold ${chartBy === mode ? "bg-[#A78BFA] text-white" : "text-[#6B7280] dark:text-[#A6ADBE]"}`}
                  >
                    {t(mode === "date" ? "byDay" : "byWeek")}
                  </button>
                ))}
              </div>
              <div className="relative">
                <button type="button" onClick={() => setHorizonOpen((value) => !value)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#E6E8EE] bg-white px-3 text-[13px] font-medium text-[#6B7280] dark:border-[#30323B] dark:bg-[#12141A] dark:text-[#A6ADBE]">
                  <CalendarDaysIcon className="h-4 w-4" />
                  {horizonLabel}
                  <ChevronDownIcon className="h-3.5 w-3.5" />
                </button>
                {horizonOpen && (
                  <div className="absolute right-0 z-10 mt-1 w-48 overflow-hidden rounded-2xl border border-[#E6E8EE] bg-white py-1 shadow-lg dark:border-[#30323B] dark:bg-[#17191F]">
                    {([
                      ["period", t("horizonPeriod")],
                      ["7", t("horizonDays", { count: 7 })],
                      ["30", t("horizonDays", { count: 30 })],
                      ["60", t("horizonDays", { count: 60 })],
                      ["90", t("horizonDays", { count: 90 })],
                    ] as const).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          setHorizon(value);
                          setHorizonOpen(false);
                        }}
                        className={`block w-full px-3 py-2.5 text-left text-[13px] ${horizon === value ? "bg-[#A78BFA]/15 font-semibold text-[#A78BFA]" : "text-[#111827] dark:text-[#F8F9FC]"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {!discreet && (
              <div className="mt-3">
                <ForecastChart
                  points={chartPoints}
                  referencePoints={referencePoints}
                  selectedDate={selectedDate}
                  onSelect={selectDate}
                  money={money}
                  opsByDate={opsByDate}
                  t={t}
                />
              </div>
            )}
            {variableCents > 0 && days.length > 0 && (
              <div className="mt-3 rounded-2xl bg-[#EEF0F5] px-3 py-3 dark:bg-[#12141A]">
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <dt className="text-xs text-[#6B7280] dark:text-[#A6ADBE]">{t("forecastVariableTotal")}</dt>
                    <dd className="mt-1 text-lg font-semibold leading-tight tabular-nums text-[#111827] dark:text-[#F8F9FC]">
                      {discreet ? "••••" : money(variableCents)}
                    </dd>
                  </div>
                  {([
                    ["forecastVariablePerDay", Math.round(variableDailyAverage)],
                    ["forecastVariablePerWeek", Math.round(variableDailyAverage * 7)],
                  ] as const).map(([label, cents]) => (
                    <div className="min-w-0" key={label}>
                      <dt className="text-xs text-[#6B7280] dark:text-[#A6ADBE]">{t(label)}</dt>
                      <dd className="mt-1 text-sm font-semibold tabular-nums text-[#111827] dark:text-[#F8F9FC]">{discreet ? "••••" : money(cents)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-xs text-[#6B7280] dark:text-[#A6ADBE]">{t("forecastVariableSpread")}</p>
                {variableRows.length > 0 && (
                  <details className="mt-2 border-t border-gray-200 text-sm dark:border-white/10">
                    <summary className="cursor-pointer py-3 text-flow-primary">{t("spendingByCategory")}</summary>
                    <ul className="space-y-2 pb-1 text-[#6B7280] dark:text-[#A6ADBE]">
                      {variableRows.map((row, index) => (
                        <li key={`${row.label}-${index}`} className="flex justify-between gap-3">
                          <span>{row.label}</span>
                          <span className="shrink-0 tabular-nums">{discreet ? "••••" : money(row.remainingCents)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </section>

          {variableTrend !== undefined && (
            <section className={`${card} px-4 py-3`}>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t("forecastVariableTrend")}</h3>
              {variableTrend ? (
                <>
                  {!discreet && (
                    <p className={`mt-1 flex items-center gap-1.5 text-sm font-semibold ${trendTone}`}>
                      {trendDelta !== 0 && <TrendIcon aria-hidden="true" className="size-4 shrink-0" />}
                      {t(trendDelta > 0 ? "forecastTrendAbove" : trendDelta < 0 ? "forecastTrendBelow" : "forecastTrendOnTrack", {
                        amount: money(Math.abs(trendDelta)),
                      })}
                    </p>
                  )}
                  <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-gray-200 pt-2 dark:border-white/10">
                    <div className="min-w-0">
                      <dt className={muted}>{t("forecastTrendActual")}</dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-gray-900 dark:text-white">{discreet ? "••••" : money(variableTrend.actualCents)}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className={muted}>{t("forecastTrendExpected")}</dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-gray-900 dark:text-white">{discreet ? "••••" : money(variableTrend.expectedCents)}</dd>
                    </div>
                  </dl>
                </>
              ) : <p className={`mt-1 ${muted}`}>{t("forecastTrendNoHistory")}</p>}
            </section>
          )}

          {(stats.overdraftDays > 0 || charges.length > 0) && (
            <div className="grid grid-cols-2 gap-2">
              {stats.overdraftDays > 0 && stats.overdraftFrom && stats.overdraftTo ? (
                <div className={`${card} px-3 py-3`}>
                  <CalendarDaysIcon className="h-4 w-4 text-[#FF758F]" />
                  <p className="mt-2 text-[14px] font-semibold text-[#FF758F]">{t("overdraftDays", { count: stats.overdraftDays })}</p>
                  <p className="mt-1 text-[11px] text-[#9299AC]">{t("overdraftRange", { from: formatDayMonth(stats.overdraftFrom, locale), to: formatDayMonth(stats.overdraftTo, locale) })}</p>
                </div>
              ) : (
                <div className={`${card} px-3 py-3`}>
                  <CalendarDaysIcon className="h-4 w-4 text-[#34D399]" />
                  <p className="mt-2 text-[14px] font-semibold text-[#34D399]">{t("balanceSafe")}</p>
                </div>
              )}
              <div className={`${card} px-3 py-3`}>
                <BanknotesIcon className="h-4 w-4 text-[#A78BFA]" />
                <p className="mt-2 text-[14px] font-semibold text-[#111827] dark:text-[#F8F9FC]">{t("upcomingChargesCount", { count: charges.length })}</p>
                <p className="mt-1 text-[11px] text-[#9299AC]">{t("upcomingChargesTotal", { amount: money(-chargeTotal) })}</p>
              </div>
            </div>
          )}

          <section className={`${card} overflow-hidden`}>
            <div className="flex gap-1 overflow-x-auto px-2 pt-2">
              {([
                ["charges", t("chargesTab", { count: charges.length })],
                ["income", t("incomeTab", { count: incomes.length })],
                ["all", t("allTab", { count: allOps.length })],
              ] as const).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setOpsTab(tab)}
                  className={`min-h-9 shrink-0 rounded-full px-3 text-[13px] font-semibold ${opsTab === tab ? "bg-[#A78BFA] text-white" : "text-[#6B7280] dark:text-[#A6ADBE]"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-2 max-h-64 space-y-1 overflow-y-auto px-2 pb-2">
              {groups.length === 0 && <p className="px-2 py-6 text-center text-sm text-[#9299AC]">{t("noForecastOperations")}</p>}
              {groups.map((group) => {
                const expanded = openGroups[group.date] ?? group.date === selectedDate;
                return (
                  <div key={group.date} className={`rounded-2xl ${selectedDate === group.date ? "bg-[#A78BFA]/10" : "bg-transparent"}`}>
                    <button
                      type="button"
                      onClick={() => setOpenGroups((current) => ({ ...current, [group.date]: !expanded }))}
                      className="flex min-h-11 w-full items-center gap-2 px-2 text-left"
                    >
                      <CalendarDaysIcon className="h-4 w-4 shrink-0 text-[#A78BFA]" />
                      <span className="min-w-0 flex-1 text-[14px] font-semibold text-[#111827] dark:text-[#F8F9FC]">{group.label}</span>
                      <span className={`text-[14px] font-semibold tabular-nums ${tone(group.net)}`}>{money(group.net)}</span>
                      {expanded ? <ChevronUpIcon className="h-4 w-4 text-[#9299AC]" /> : <ChevronDownIcon className="h-4 w-4 text-[#9299AC]" />}
                    </button>
                    {expanded && (
                      <div className="space-y-1 px-2 pb-2">
                        {group.items.map((op) => (
                          <div key={op.id} className="flex items-center gap-2 rounded-xl px-1 py-1.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: op.color }}>
                              <CategoryIcon name={op.iconName} className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-medium text-[#111827] dark:text-[#F8F9FC]">{op.label}</span>
                              {op.simulated && <span className="text-[11px] text-[#A78BFA]">{t("simulatedTag")}</span>}
                            </span>
                            <span className={`shrink-0 text-[13px] font-semibold tabular-nums ${op.kind === "income" ? "text-[#34D399]" : "text-[#FF758F]"}`}>
                              {op.kind === "income" ? money(op.amountCents) : money(-op.amountCents)}
                            </span>
                            {op.simulated && (
                              <button
                                type="button"
                                aria-label={t("simulationRemove")}
                                onClick={() => {
                                  setSimulations((list) => list.filter((item) => item.id !== op.id));
                                  if (simulationAdded?.id === op.id) setSimulationAdded(null);
                                }}
                                className="text-[11px] font-semibold text-[#A78BFA]"
                              >
                                {t("simulationRemove")}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {simulations.length > 0 && (
            <button type="button" onClick={() => {
              setSimulations([]);
              setSimulationAdded(null);
            }} className="w-full text-center text-[13px] font-semibold text-[#A78BFA]">
              {t("simulationReset")}
            </button>
          )}
        </div>

        <div className="shrink-0 border-t border-[#E6E8EE] bg-[#F5F7FA] px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] dark:border-[#30323B] dark:bg-[#0B0C10]">
          {simOpen ? (
            <section className="max-h-[min(24rem,50dvh)] space-y-3 overflow-y-auto">
              <p className="text-[15px] font-semibold text-[#111827] dark:text-[#F8F9FC]">{t("simulationTitle")}</p>
              <div className="grid grid-cols-2 gap-2">
                {(["expense", "income"] as const).map((kind) => (
                  <button key={kind} type="button" onClick={() => setSimKind(kind)} className={`min-h-11 rounded-full text-[13px] font-semibold ${simKind === kind ? "bg-[#A78BFA] text-white" : "bg-[#EEF0F5] text-[#6B7280] dark:bg-[#12141A] dark:text-[#A6ADBE]"}`}>
                    {t(kind === "expense" ? "simulationExpense" : "simulationIncome")}
                  </button>
                ))}
              </div>
              <input
                type="number"
                inputMode="decimal"
                value={simAmount}
                onChange={(event) => setSimAmount(event.target.value)}
                placeholder="0,00"
                className="box-border w-full min-w-0 max-w-full rounded-2xl border border-[#E6E8EE] bg-white px-4 py-3 text-base outline-none dark:border-[#30323B] dark:bg-[#12141A]"
              />
              <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-[#E6E8EE] bg-white dark:border-[#30323B] dark:bg-[#12141A]">
                <input
                  type="date"
                  min={today}
                  value={simDate}
                  onChange={(event) => setSimDate(event.target.value)}
                  className="box-border block w-full min-w-0 max-w-full bg-transparent px-4 py-3 text-base outline-none [color-scheme:light] dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:ml-0"
                />
              </div>
              <input
                type="text"
                value={simLabel}
                onChange={(event) => setSimLabel(event.target.value)}
                placeholder={t("simulationLabel")}
                className="box-border w-full min-w-0 max-w-full rounded-2xl border border-[#E6E8EE] bg-white px-4 py-3 text-base outline-none dark:border-[#30323B] dark:bg-[#12141A]"
              />
              {simulationError && <p role="alert" className="text-sm text-[#A2185C] dark:text-[#FF8A9B]">{t(simulationError)}</p>}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => {
                  setSimulationError(null);
                  setSimOpen(false);
                }} className="min-h-12 rounded-2xl bg-[#EEF0F5] text-[14px] font-semibold text-[#6B7280] dark:bg-[#12141A] dark:text-[#A6ADBE]">{t("close")}</button>
                <button type="button" onClick={addSimulation} className="min-h-12 rounded-2xl bg-[#6D4AFF] text-[14px] font-semibold text-white">{t("simulationAdd")}</button>
              </div>
            </section>
          ) : (
            <button type="button" onClick={() => setSimOpen(true)} className="flex min-h-12 w-full items-center justify-between rounded-2xl bg-[#6D4AFF] px-4 text-[15px] font-semibold text-white">
              <span className="inline-flex items-center gap-2">
                <CalculatorIcon className="h-5 w-5" />
                {t("simulateOperation")}
              </span>
              <span aria-hidden>→</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
