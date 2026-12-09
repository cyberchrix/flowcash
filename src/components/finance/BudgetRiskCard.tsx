import Link from "next/link";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { useLocale } from "@/contexts/LocaleContext";
import { consumedPercent } from "@/lib/finance/budget";
import type { BudgetWatch } from "@/lib/finance/budgetRisk";
import type { BudgetHistoricalAverage } from "@/lib/finance/spending";
import { formatMoney, formatNumericDayMonth } from "@/lib/i18n/messages";
import { WidgetBetaBadge } from "./WidgetBetaBadge";
import { ProgressBar } from "./PeriodControls";

const TILE_COLORS = [
  "bg-fuchsia-50 text-fuchsia-800 dark:bg-fuchsia-400/10 dark:text-fuchsia-200",
  "bg-sky-50 text-sky-800 dark:bg-sky-400/10 dark:text-sky-200",
  "bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200",
];

type RiskRow = BudgetWatch & { name: string; href: string; average: BudgetHistoricalAverage | null };

export function BudgetRiskCard({ rows, hasAlerts, hasBudget, incompleteBudget, insufficientHistory, periodStart, periodEnd, hideAmounts, money, onOpenForecast }: {
  rows: RiskRow[];
  hasAlerts: boolean;
  hasBudget: boolean;
  incompleteBudget: boolean;
  insufficientHistory: boolean;
  periodStart: string;
  periodEnd: string;
  hideAmounts: boolean;
  money: (cents: number) => string;
  onOpenForecast?: () => void;
}) {
  const { locale, t } = useLocale();
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });

  return (
    <section className="rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="text-[17px] font-semibold leading-snug tracking-tight text-gray-900 dark:text-white">{t("budgetRiskTitle")}</h2>
          <WidgetBetaBadge widget="budgetRisk" />
        </div>
        <span className="text-xs tabular-nums text-gray-600 dark:text-gray-400">
          {formatNumericDayMonth(periodStart, locale)} – {formatNumericDayMonth(periodEnd, locale)}
        </span>
      </header>
      {rows.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 gap-2 min-[480px]:grid-cols-3">
          {rows.map(({ categoryId, href, monthlyLimitCents, name, spentCents, average }, index) => {
            const usage = hideAmounts ? null : consumedPercent(Math.max(0, spentCents), monthlyLimitCents);
            return (
              <li key={categoryId} className={`flex min-w-0 flex-col rounded-2xl ${TILE_COLORS[index % TILE_COLORS.length]}`}>
                <Link
                  href={href}
                  className="flex flex-1 flex-col gap-1 rounded-2xl p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-primary"
                >
                  <span className="flex items-start justify-between gap-1 text-xs font-semibold">
                    <span className="min-w-0 truncate" title={name}>{name}</span>
                    <ChevronRightIcon aria-hidden="true" className="size-3.5 shrink-0" />
                  </span>
                  <span className="break-words text-base font-semibold tabular-nums text-gray-950 dark:text-white">{money(spentCents)}</span>
                  <span className="text-xs">
                    {monthlyLimitCents === null
                      ? t("budgetRiskTileNoLimit")
                      : t("budgetRiskTileLimit", { amount: formatMoney(monthlyLimitCents, locale, { omitWholeDecimals: true }) })}
                  </span>
                  {usage !== null && (
                    <div className="my-1 space-y-1">
                      <span className="block text-xs tabular-nums">
                        {t("budgetRiskTileUsed", { percent: percent.format(usage / 100) })}
                      </span>
                      <div aria-hidden="true">
                        <ProgressBar value={usage} color="currentColor" />
                      </div>
                    </div>
                  )}
                  {average && (
                    <span className="text-xs">{t("budgetRiskTileAverage", {
                      amount: money(average.cents),
                      months: average.months,
                    })}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {!rows.length && !hasAlerts && hasBudget && !incompleteBudget && !insufficientHistory && (
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{t("budgetRiskClear")}</p>
      )}
      {!rows.length && insufficientHistory && (
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{t("budgetRiskInsufficient")}</p>
      )}
      {(incompleteBudget || !hasBudget || rows.some((row) => row.limitCents === null)) && (
        <>
          {!rows.length && <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
            {t(incompleteBudget ? "budgetRiskIncomplete" : "budgetRiskNoBudget")}
          </p>}
          <Link href="/budget" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#5935D6] hover:underline dark:text-[#C4B5FD]">
            {t("budgetRiskManage")}
          </Link>
        </>
      )}
      {hasAlerts && onOpenForecast && (
        <button type="button" aria-haspopup="dialog" onClick={onOpenForecast} className="mt-1 flex min-h-11 items-center gap-1.5 text-left text-sm font-semibold text-[#5935D6] hover:underline dark:text-[#C4B5FD]">
          {t("openForecast")}
          <ChevronRightIcon aria-hidden="true" className="size-4" />
        </button>
      )}
    </section>
  );
}
