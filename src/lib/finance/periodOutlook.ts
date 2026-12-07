import { getDayOfMonth } from "@/lib/date";
import { isVariableSpendCategory } from "@/lib/transactions/categoryNames";
import { incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { accountBalance } from "./accountBalance";
import { upcomingFixedCharges, type PlannedCharge } from "./budget";
import { openingBalanceCents, monthFlowsFromTransactions } from "./openingBalance";
import { rangeFor } from "./period";
import { fundedPeriodEnd } from "./paydayTrough";
import { configuredPeriodPayday, paydayByFundedMonth, transactionMonth, type MonthStart, type PaydayRule } from "./salaryPeriod";
import { totalsFor, type SpendingTransaction } from "./spending";
import { variableForecast } from "./variableForecast";

export type OutlookCategory = { id: string; name: string; nameEn?: string | null; name_en?: string | null };

export type OutlookExpense = {
  category_id: string | null;
  amount: number | string;
  currency?: string | null;
  expense_type?: string | null;
  active?: boolean | null;
  expense_date: string;
  label?: string | null;
  match_pattern?: string | null;
};

export function variableCategoryIds(categories: OutlookCategory[]) {
  return new Set(categories.filter((category) => isVariableSpendCategory(category)).map((category) => category.id));
}

export function chargesFromExpenses(expenses: OutlookExpense[], variableIds: ReadonlySet<string>): PlannedCharge[] {
  return expenses
    .filter((expense) => (expense.currency || "EUR") === "EUR")
    .map((expense) => ({
      categoryId: expense.category_id,
      amountCents: Math.round(Number(expense.amount) * 100),
      type: expense.category_id && variableIds.has(expense.category_id)
        ? "variable" as const
        : expense.expense_type === "fixed_once" || expense.expense_type === "variable"
          ? expense.expense_type
          : "fixed_recurring",
      active: expense.active !== false,
      day: getDayOfMonth(expense.expense_date),
      onceMonth: expense.expense_type === "fixed_once" ? `${expense.expense_date.slice(0, 7)}-01` : null,
      label: expense.label ?? "",
      matchPattern: expense.match_pattern ?? null,
    }));
}

export function periodOutlook(input: {
  transactions: SpendingTransaction[];
  charges: PlannedCharge[];
  openings: Record<string, number>;
  categories: OutlookCategory[];
  monthStart: MonthStart;
  paydayRule?: PaydayRule | null;
  today: string;
  period: string;
  applyOpening: boolean;
}) {
  const salaryIds = incomeCategoryIds(input.categories.map((category) => ({ id: category.id, name: category.name, parentId: null })));
  const paydays = paydayByFundedMonth(input.transactions, salaryIds, input.paydayRule);
  const monthOf = (date: string) => transactionMonth(date, paydays, input.monthStart, input.paydayRule);
  const flows = monthFlowsFromTransactions(input.transactions, salaryIds, "EUR", input.monthStart, input.paydayRule);
  const openingMap = new Map(Object.entries(input.applyOpening ? input.openings : {}));
  const periodRows = input.transactions.filter((row) => monthOf(row.date) === input.period);
  const totals = totalsFor(periodRows, "EUR");
  const range = rangeFor("month", `${input.period}-01`, 1);
  const payday = paydays.get(input.period) ?? configuredPeriodPayday(paydays, input.period, input.paydayRule) ?? range.start;
  const periodStart = input.monthStart === "calendar" ? range.start : payday;
  const periodEnd = input.monthStart === "calendar"
    ? range.end
    : fundedPeriodEnd(paydays, payday, input.period, input.paydayRule);
  const upcoming = upcomingFixedCharges(input.charges, { start: periodStart, end: periodEnd }, input.today, periodRows);
  const upcomingCents = upcoming.reduce((sum, charge) => sum + charge.amountCents, 0);
  const balance = accountBalance({
    openingCents: openingBalanceCents(input.period, flows, openingMap),
    incomeCents: totals.income,
    spentCents: totals.netSpend,
    upcomingCents,
  });
  const ids = variableCategoryIds(input.categories);
  for (const charge of input.charges) {
    if (charge.active && charge.type === "variable" && charge.categoryId) ids.add(charge.categoryId);
  }
  const spentByPeriod = new Map<string, Record<string, number>>();
  for (const row of input.transactions) {
    if (row.kind !== "expense" || row.amountCents >= 0 || !row.categoryId || !ids.has(row.categoryId)) continue;
    const key = monthOf(row.date);
    const bucket = spentByPeriod.get(key) ?? {};
    bucket[row.categoryId] = (bucket[row.categoryId] ?? 0) + -row.amountCents;
    spentByPeriod.set(key, bucket);
  }
  const variable = variableForecast({
    periods: [...spentByPeriod.entries()].map(([key, spent]) => ({ key, spent })),
    currentKey: input.period,
    categoryIds: [...ids],
  });
  const current = monthOf(input.today) === input.period;
  return {
    period: input.period,
    current,
    openingCents: balance.openingCents,
    incomeCents: balance.incomeCents,
    spentCents: balance.spentCents,
    upcomingCents: balance.upcomingCents,
    variableCents: current ? variable.remainingCents : 0,
    currentCents: balance.currentCents,
    forecastCents: balance.forecastCents - (current ? variable.remainingCents : 0),
  };
}
