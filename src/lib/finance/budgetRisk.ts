import { budgetForMonth, fixedChargeStatus, proratedAllowance, type MonthBudget, type PlannedCharge } from "./budget";
import { inclusiveDays, monthsTouched, shiftDate, type DateRange } from "./period";
import { spendingCents, type SpendingTransaction } from "./spending";
import { categoryRoot } from "@/lib/transactions/bankCategories";

type CategoryBudget = MonthBudget & { categoryId: string };

export type BudgetRisk = {
  categoryId: string;
  categoryIds: string[];
  spentCents: number;
  limitCents: number;
  monthlyLimitCents: number | null;
  excessCents: number;
  projectedDate: string | null;
};

export type BudgetWatch = Pick<BudgetRisk, "categoryId" | "categoryIds" | "spentCents" | "monthlyLimitCents"> & {
  limitCents: number | null;
  partialLimit?: { cents: number; missingMonths: string[] };
};

export function budgetRisks({ range, today, currency, budgets, categories, transactions, charges, includeUpcoming, watchedIds = [] }: {
  range: DateRange;
  today: string;
  currency: string;
  budgets: CategoryBudget[];
  categories: { id: string; parentId: string | null }[];
  transactions: SpendingTransaction[];
  charges: PlannedCharge[];
  includeUpcoming: boolean;
  watchedIds?: string[];
}) {
  const alerts: BudgetRisk[] = [];
  const watched: BudgetWatch[] = [];
  let hasBudget = false;
  let incompleteBudget = false;
  let insufficientHistory = false;
  if (today < range.start || today > range.end) return { alerts, watched, hasBudget, incompleteBudget, insufficientHistory };

  const parents = new Map(categories.map(({ id, parentId }) => [id, parentId]));
  const posted = transactions.filter((row) => row.currency === currency && row.date >= range.start && row.date <= today);
  const { upcoming, matchedPostedIndices } = fixedChargeStatus(charges, range, posted);
  const elapsedDays = inclusiveDays(range.start, today);
  const months = monthsTouched(range);
  const eligible = budgets.filter((budget) => parents.has(budget.categoryId));
  const priority = new Set(watchedIds.filter((id) => parents.has(id)));
  for (const categoryId of new Set([...priority, ...eligible.map((budget) => budget.categoryId)])) {
    const limits = eligible.filter((budget) => budget.categoryId === categoryId);
    const applied = months.map((month) => budgetForMonth(limits, month));
    const missingMonths = months.filter((_, index) => !applied[index]);
    const hasPartialLimit = applied.some(Boolean) && missingMonths.length > 0;
    const categoryIds = categories.filter(({ id }) => id === categoryId || categoryRoot(id, parents) === categoryId).map(({ id }) => id);
    const included = new Set(categoryIds);
    let spentCents = 0;
    let variableCents = 0;
    let variableDebits = 0;
    for (const [index, row] of posted.entries()) {
      if (!row.categoryId || !included.has(row.categoryId)) continue;
      const spend = spendingCents(row);
      spentCents += spend;
      if (matchedPostedIndices.has(index)) continue;
      variableCents += spend;
      if (spend > 0) variableDebits += 1;
    }

    const allowanceCents = proratedAllowance(limits, range).cents;
    const limitCents = missingMonths.length ? null : allowanceCents;
    const monthlyLimitCents = budgetForMonth(limits, `${today.slice(0, 7)}-01`)?.amountCents ?? null;
    if (priority.has(categoryId)) {
      watched.push({
        categoryId, categoryIds, spentCents, limitCents, monthlyLimitCents,
        ...(hasPartialLimit ? { partialLimit: { cents: allowanceCents, missingMonths } } : {}),
      });
    }
    if (limitCents === null) {
      if (hasPartialLimit) incompleteBudget = true;
      continue;
    }

    hasBudget = true;
    const base = { categoryId, categoryIds, limitCents, monthlyLimitCents, spentCents };
    if (spentCents > limitCents) {
      alerts.push({ ...base, excessCents: spentCents - limitCents, projectedDate: null });
      continue;
    }

    const variable = applied.some((budget) => budget?.forecast === "variable");
    const hasPace = elapsedDays >= 5 && variableDebits >= 2;
    if (variable && !hasPace && today < range.end) insufficientHistory = true;
    const dailySpend = variable && hasPace ? Math.max(0, variableCents) / elapsedDays : 0;
    const dueByDate = new Map<string, number>();
    for (const charge of includeUpcoming ? upcoming : []) {
      if (!charge.categoryId || !included.has(charge.categoryId)) continue;
      const date = charge.due < today ? today : charge.due;
      dueByDate.set(date, (dueByDate.get(date) ?? 0) + charge.amountCents);
    }

    let projectedDate: string | null = null;
    let projectedCents = spentCents;
    let dueCents = 0;
    for (let date = today, daysAhead = 0; date <= range.end; date = shiftDate(date, 1), daysAhead += 1) {
      dueCents += dueByDate.get(date) ?? 0;
      projectedCents = spentCents + dueCents + Math.round(dailySpend * daysAhead);
      if (projectedCents > limitCents) projectedDate ??= date;
    }
    if (projectedDate) alerts.push({ ...base, excessCents: projectedCents - limitCents, projectedDate });
  }

  alerts.sort((left, right) => (left.projectedDate ?? "").localeCompare(right.projectedDate ?? "")
    || right.excessCents - left.excessCents || left.categoryId.localeCompare(right.categoryId));
  return { alerts, watched, hasBudget, incompleteBudget, insufficientHistory };
}
