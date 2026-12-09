import { BudgetStatus } from "./budget";
import { PaceResult } from "./pace";
import { formatDayMonth, formatMoney, translate, type Locale } from "@/lib/i18n/messages";

export type Insight = { id: string; text: string };

export function buildInsights(input: {
  categoryName?: string;
  spentCents: number;
  previousSpentCents: number | null;
  budgetCents: number | null;
  status: BudgetStatus;
  pace: PaceResult;
  topMerchant?: string | null;
  comparisonLabel: string;
  locale: Locale;
}): Insight[] {
  const insights: Insight[] = [];
  const { locale } = input;
  if (input.previousSpentCents != null && input.previousSpentCents > 0 && input.spentCents > 0) {
    const change = Math.round(((input.spentCents - input.previousSpentCents) / input.previousSpentCents) * 100);
    if (Math.abs(change) >= 10 && input.categoryName) {
      insights.push({
        id: "category-change",
        text: translate(locale, change > 0 ? "budgetInsightHigher" : "budgetInsightLower", {
          category: input.categoryName, percent: Math.abs(change), period: input.comparisonLabel,
        }),
      });
    }
  }

  if (input.budgetCents && input.budgetCents > 0) {
    const used = Math.round((input.spentCents / input.budgetCents) * 100);
    if (used >= 80 && input.categoryName) {
      insights.push({
        id: "budget-used",
        text: translate(locale, "budgetInsightUsed", { percent: used, category: input.categoryName }),
      });
    }
  }

  if (input.pace.estimate && input.pace.overshootCents > 0) {
    insights.push({
      id: "pace",
      text: translate(locale, "budgetInsightPace"),
    });
  }

  if (input.pace.estimate && input.pace.remainingPerDayCents != null && input.pace.remainingDays > 0 && input.pace.remainingPerDayCents >= 0) {
    const days = new Intl.NumberFormat(locale, { style: "unit", unit: "day", unitDisplay: "long" }).format(input.pace.remainingDays);
    insights.push({
      id: "allowance",
      text: translate(locale, "budgetInsightAllowance", { amount: formatMoney(input.pace.remainingPerDayCents, locale), days }),
    });
  }

  if (input.topMerchant && input.spentCents > 0) {
    insights.push({
      id: "merchant",
      text: translate(locale, "budgetInsightMerchant", { merchant: input.topMerchant }),
    });
  }

  if (input.pace.coverageLimited && input.pace.coverageDate) {
    insights.push({
      id: "coverage",
      text: translate(locale, "budgetInsightCoverage", { date: formatDayMonth(input.pace.coverageDate, locale) }),
    });
  }

  return insights.slice(0, 4);
}

export function percentChange(current: number, previous: number | null): number | null {
  if (previous == null || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
