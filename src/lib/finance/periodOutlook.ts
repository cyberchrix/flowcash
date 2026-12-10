import { getDayOfMonth } from "@/lib/date";
import { incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { isVariableExpenseLabel } from "@/lib/transactions/categoryNames";
import { accountBalance } from "./accountBalance";
import { upcomingFixedCharges, type PlannedCharge } from "./budget";
import { openingBalanceCents, monthFlowsFromTransactions } from "./openingBalance";
import { rangeFor } from "./period";
import { fundedPeriodEnd } from "./paydayTrough";
import { configuredPeriodPayday, paydayByFundedMonth, transactionMonth, type MonthStart, type PaydayRule } from "./salaryPeriod";
import { totalsFor, type SpendingTransaction } from "./spending";
import { forecastVariableSpending, type ForecastBudget } from "./variableForecast";

export type OutlookCategory = { id: string; name: string; nameEn?: string | null; name_en?: string | null; parentId?: string | null };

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

export function chargesFromExpenses(expenses: OutlookExpense[]): PlannedCharge[] {
  return expenses
    .filter((expense) => (expense.currency || "EUR") === "EUR")
    .map((expense) => {
      const label = expense.label ?? "";
      const type = expense.expense_type === "variable" || isVariableExpenseLabel(label) ? "variable"
        : expense.expense_type === "fixed_once" ? "fixed_once"
        : "fixed_recurring";
      return {
        categoryId: expense.category_id,
        amountCents: Math.round(Number(expense.amount) * 100),
        type,
        active: expense.active !== false,
        day: getDayOfMonth(expense.expense_date),
        onceMonth: type === "fixed_once" ? `${expense.expense_date.slice(0, 7)}-01` : null,
        label,
        matchPattern: expense.match_pattern ?? null,
      };
    });
}

export function periodOutlook(input: {
  transactions: SpendingTransaction[];
  charges: PlannedCharge[];
  openings: Record<string, number>;
  categories: OutlookCategory[];
  budgets?: ForecastBudget[];
  monthStart: MonthStart;
  paydayRule?: PaydayRule | null;
  today: string;
  period: string;
  applySharedSettings: boolean;
}) {
  const salaryIds = incomeCategoryIds(input.categories.map(({ id, name, parentId }) => ({ id, name, parentId: parentId ?? null })));
  const paydays = paydayByFundedMonth(input.transactions, salaryIds, input.paydayRule);
  const monthOf = (date: string) => transactionMonth(date, paydays, input.monthStart, input.paydayRule);
  const flows = monthFlowsFromTransactions(input.transactions, salaryIds, "EUR", input.monthStart, input.paydayRule);
  const openingMap = new Map(Object.entries(input.applySharedSettings ? input.openings : {}));
  const periodRows = input.transactions.filter((row) => monthOf(row.date) === input.period);
  const totals = totalsFor(periodRows, "EUR");
  const range = rangeFor("month", `${input.period}-01`, 1);
  const payday = paydays.get(input.period) ?? configuredPeriodPayday(paydays, input.period, input.paydayRule) ?? range.start;
  const periodStart = input.monthStart === "calendar" ? range.start : payday;
  const periodEnd = input.monthStart === "calendar"
    ? range.end
    : fundedPeriodEnd(paydays, payday, input.period, input.paydayRule);
  const upcoming = upcomingFixedCharges(input.applySharedSettings ? input.charges : [], { start: periodStart, end: periodEnd }, input.today, periodRows.filter((row) => row.currency === "EUR"));
  const upcomingCents = upcoming.reduce((sum, charge) => sum + charge.amountCents, 0);
  const balance = accountBalance({
    openingCents: openingBalanceCents(input.period, flows, openingMap),
    incomeCents: totals.income,
    spentCents: totals.netSpend,
    upcomingCents,
  });
  const current = monthOf(input.today) === input.period;
  const variableCents = current ? forecastVariableSpending({
    transactions: input.transactions, categories: input.categories, upcoming,
    budgets: input.applySharedSettings ? input.budgets ?? [] : [], range: { start: periodStart, end: periodEnd },
    today: input.today, currentKey: input.period, monthOf, currency: "EUR",
  }).remainingCents : 0;
  return {
    period: input.period,
    current,
    openingCents: balance.openingCents,
    incomeCents: balance.incomeCents,
    spentCents: balance.spentCents,
    upcomingCents: balance.upcomingCents,
    variableCents,
    currentCents: balance.currentCents,
    forecastCents: balance.forecastCents - variableCents,
  };
}
