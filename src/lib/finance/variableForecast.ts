import { inclusiveDays, rangeFor, shiftAnchor, shiftDate } from "./period";
import { configuredPeriodPayday, type MonthStart, type PaydayRule } from "./salaryPeriod";
import { spendingCents, type SpendingTransaction } from "./spending";

export type VariablePeriod = { key: string; spent: Record<string, number> };

export type VariableForecastRow = {
  id: string;
  pastCents: number[];
  typicalCents: number;
  spentCents: number;
  remainingCents: number;
};

function median(values: number[]) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

export type VariableSpendingTrend = { actualCents: number; expectedCents: number };

export function variableSpendingTrend(input: {
  transactions: SpendingTransaction[];
  categoryIds: ReadonlySet<string>;
  currency: string;
  period: string;
  periodStart: string;
  today: string;
  monthStart: MonthStart;
  paydays: ReadonlyMap<string, string>;
  paydayRule?: PaydayRule | null;
}): VariableSpendingTrend | null {
  const { transactions, categoryIds, currency, period, periodStart, today, monthStart, paydays, paydayRule } = input;
  const elapsedDays = inclusiveDays(periodStart, today);
  if (!categoryIds.size || elapsedDays < 1) return null;

  const history = transactions.filter((row) => row.currency === currency && row.date <= today);
  const firstDate = history.reduce((first, row) => row.date < first ? row.date : first, today);
  const spendThrough = (start: string, end: string) => history.reduce((sum, row) => (
    row.date >= start && row.date <= end && row.categoryId && categoryIds.has(row.categoryId)
      ? sum + spendingCents(row)
      : sum
  ), 0);

  const comparable: number[] = [];
  for (let offset = 1; offset <= 6; offset += 1) {
    const anchor = shiftAnchor("month", `${period}-01`, -offset);
    const calendar = rangeFor("month", anchor);
    const next = shiftAnchor("month", anchor, 1).slice(0, 7);
    const start = monthStart === "salary" ? paydays.get(anchor.slice(0, 7)) ?? configuredPeriodPayday(paydays, anchor.slice(0, 7), paydayRule) : calendar.start;
    const nextPayday = paydays.get(next) ?? configuredPeriodPayday(paydays, next, paydayRule);
    const end = monthStart === "salary" ? nextPayday && shiftDate(nextPayday, -1) : calendar.end;
    if (!start || !end || start < firstDate || end >= periodStart) continue;
    const cutoff = shiftDate(start, elapsedDays - 1);
    if (cutoff > end || !history.some((row) => row.date >= start && row.date <= end)) continue;
    comparable.push(spendThrough(start, cutoff));
  }
  if (comparable.length < 2) return null;
  return { actualCents: spendThrough(periodStart, today), expectedCents: median(comparable) };
}

/**
 * Reserves the variable spending still needed to reach a category's usual
 * period. The usual amount is the median of the last six periods. A fast
 * start is not projected across the days left: once the usual amount is
 * already posted, nothing more is reserved.
 */
export function variableForecast(input: {
  periods: VariablePeriod[];
  currentKey: string;
  categoryIds: string[];
}): { remainingCents: number; rows: VariableForecastRow[] } {
  const past = input.periods
    .filter((period) => period.key < input.currentKey)
    .sort((left, right) => left.key.localeCompare(right.key))
    .slice(-6);
  const current = input.periods.find((period) => period.key === input.currentKey)?.spent ?? {};
  const rows = input.categoryIds.map((id) => {
    const pastCents = past.map((period) => Math.max(period.spent[id] ?? 0, 0)).filter((cents) => cents > 0);
    const typicalCents = median(pastCents);
    const spentCents = Math.max(current[id] ?? 0, 0);
    const projectedCents = Math.max(typicalCents, spentCents);
    return {
      id,
      pastCents,
      typicalCents,
      spentCents,
      remainingCents: projectedCents - spentCents,
    };
  });
  return {
    remainingCents: rows.reduce((sum, row) => sum + row.remainingCents, 0),
    rows,
  };
}
