import { inclusiveDays, rangeFor, shiftAnchor, shiftDate } from "./period";
import { configuredPeriodPayday, type MonthStart, type PaydayRule } from "./salaryPeriod";
import { budgetHistoricalAverage, spendingCents, type SpendingTransaction } from "./spending";
import { budgetForMonth, proratedAllowance, type MonthBudget, type UpcomingCharge } from "./budget";
import { monthsTouched, type DateRange } from "./period";
import { isVariableSpendCategory, type NamedCategory } from "@/lib/transactions/categoryNames";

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

export type ForecastBudget = MonthBudget & { categoryId: string };

export function forecastBudgetsFromRows(rows: {
  category_id: string;
  effective_month: string;
  amount_cents: number | string;
  active: boolean;
  forecast: "variable" | "fixed";
}[]): ForecastBudget[] {
  return rows.map((row) => ({
    categoryId: row.category_id,
    month: row.effective_month,
    amountCents: Number(row.amount_cents),
    active: row.active,
    forecast: row.forecast,
  }));
}

export function forecastVariableSpending({ transactions, categories, upcoming, budgets, range, currentKey, today, monthOf, currency }: {
  transactions: SpendingTransaction[];
  categories: (NamedCategory & { id: string; parentId?: string | null })[];
  upcoming: UpcomingCharge[];
  budgets: ForecastBudget[];
  range: DateRange;
  currentKey: string;
  today: string;
  monthOf: (date: string) => string;
  currency: string;
}) {
  const relevantMonths = monthsTouched(range);
  const budgetsByCategory = new Map<string, ForecastBudget[]>();
  const knownIds = new Set(categories.map((category) => category.id));
  for (const budget of budgets) {
    if (!knownIds.has(budget.categoryId)) continue;
    const categoryBudgets = budgetsByCategory.get(budget.categoryId) ?? [];
    categoryBudgets.push(budget);
    budgetsByCategory.set(budget.categoryId, categoryBudgets);
  }
  const activeBudgets = new Map<string, MonthBudget[]>();
  for (const [id, records] of budgetsByCategory) {
    const applied = relevantMonths.map((month): MonthBudget => {
      const budget = budgetForMonth(records, month);
      return { month, amountCents: budget?.amountCents ?? 0, active: budget !== null, forecast: budget?.forecast ?? "variable" };
    });
    if (applied.some((record) => record.active)) activeBudgets.set(id, applied);
  }
  const ids = new Set([...activeBudgets.keys(), ...categories.filter(isVariableSpendCategory).map((category) => category.id)]);
  const childrenByParent = new Map<string, string[]>();
  for (const { id, parentId } of categories) {
    if (!parentId || !activeBudgets.has(parentId)) continue;
    const children = childrenByParent.get(parentId) ?? [];
    children.push(id);
    childrenByParent.set(parentId, children);
  }
  const coveredChildren = new Set([...childrenByParent.values()].flat());
  const relevantIds = new Set([...ids, ...coveredChildren]);
  const history = transactions.filter((row) => row.currency === currency && row.date <= today);
  const currentSpending = new Map<string, number>();
  for (const row of history) {
    if (!row.categoryId || !relevantIds.has(row.categoryId) || row.date < range.start || monthOf(row.date) !== currentKey) continue;
    currentSpending.set(row.categoryId, (currentSpending.get(row.categoryId) ?? 0) + spendingCents(row));
  }

  const project = (id: string, categoryIds: string[], useLimit = true) => {
    const average = budgetHistoricalAverage(history, currency, currentKey, categoryIds, monthOf);
    const typicalCents = Math.max(0, average?.cents ?? 0);
    const spentCents = Math.max(0, categoryIds.reduce((sum, categoryId) => sum + (currentSpending.get(categoryId) ?? 0), 0));
    const records = useLimit ? activeBudgets.get(id) : undefined;
    const limitCents = records ? proratedAllowance(records, range).cents : null;
    const fallbackCents = records?.some((record) => record.active && record.forecast === "variable") ? limitCents ?? 0 : 0;
    const scopedIds = new Set(categoryIds);
    const fixedCents = upcoming.reduce((sum, charge) => charge.categoryId && scopedIds.has(charge.categoryId) ? sum + charge.amountCents : sum, 0);
    return {
      id,
      typicalCents,
      spentCents,
      categoryIds,
      limitCents,
      remainingCents: Math.max(0, (average ? typicalCents : fallbackCents) - spentCents - fixedCents),
    };
  };
  const rows = [...ids].filter((id) => !coveredChildren.has(id)).map((id) => {
    const children = childrenByParent.get(id) ?? [];
    const parent = project(id, [id, ...children]);
    if (!children.length) return parent;
    // The parent covers the same expenses as its children. Honor the larger reserve once.
    const breakdown = children.reduce((sum, child) => sum + project(child, [child]).remainingCents, project(id, [id], false).remainingCents);
    return { ...parent, remainingCents: Math.max(parent.remainingCents, breakdown) };
  });
  return { rows, remainingCents: rows.reduce((sum, row) => sum + row.remainingCents, 0) };
}
