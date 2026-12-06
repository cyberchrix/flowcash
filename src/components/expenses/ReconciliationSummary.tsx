"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getCategories } from "@/lib/supabase/categories";
import { getTransactions } from "@/lib/supabase/transactions";
import { loadMonthStart } from "@/lib/supabase/settings";
import { formatCents } from "@/components/finance/PeriodControls";
import { expenseStatus, planSummary, PlannedExpense } from "@/lib/finance/reconcile";
import { SpendingTransaction } from "@/lib/finance/spending";
import { formatISODate, shiftDate } from "@/lib/finance/period";
import { resolveNextPayday } from "@/lib/finance/paydayTrough";
import { monthPeriodBounds, paydayByFundedMonth, transactionMonth } from "@/lib/finance/salaryPeriod";
import { getDayOfMonth } from "@/lib/date";
import { incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { isVariableSpendCategory } from "@/lib/transactions/categoryNames";
import { useLocale } from "@/contexts/LocaleContext";

type ExpenseInput = {
  id: string;
  label: string;
  amount: number;
  currency: string;
  category_id: string | null;
  expense_date: string;
  active?: boolean;
  expense_type?: "fixed_recurring" | "fixed_once" | "variable";
  match_mode?: "merchant" | "category" | "manual" | "none";
  match_pattern?: string | null;
  amount_tolerance_cents?: number;
  date_tolerance_days?: number;
  categories?: { name: string; name_en?: string | null } | null;
};

type Totals = { planned: number; actual: number };

export function ReconciliationSummary({
  userId,
  expenses,
  onActual,
}: {
  userId: string;
  expenses: ExpenseInput[];
  onActual: (actual: Record<string, { cents: number; status: string }>) => void;
}) {
  const { t } = useLocale();
  const [summary, setSummary] = useState<{ fixed: Totals; variable: Totals }>({
    fixed: { planned: 0, actual: 0 },
    variable: { planned: 0, actual: 0 },
  });

  useEffect(() => {
    const load = async () => {
      const today = formatISODate(new Date());
      const calendarMonth = today.slice(0, 7);
      const monthStart = await loadMonthStart(userId);
      const bounds = monthPeriodBounds(calendarMonth, monthStart);
      const [transactions, categoryRows] = await Promise.all([
        getTransactions(userId, { start: bounds.start, end: bounds.end }),
        getCategories(userId),
      ]);
      const salaryIds = incomeCategoryIds(categoryRows.map((category) => ({
        id: category.id,
        name: category.name,
        parentId: category.parent_id ?? null,
      })));
      const rows: SpendingTransaction[] = transactions.map((row) => ({
        id: row.id,
        date: row.transaction_date,
        amountCents: Number(row.amount_cents),
        kind: row.kind,
        categoryId: row.category_id,
        merchant: `${row.normalized_merchant} ${row.full_label}`,
        currency: row.currency || "EUR",
      }));
      const paydays = paydayByFundedMonth(rows, salaryIds);
      const funded = transactionMonth(today, paydays, monthStart);
      const periodStart = monthStart === "calendar" ? `${funded}-01` : paydays.get(funded) ?? monthPeriodBounds(funded, monthStart).start;
      const periodEnd = monthStart === "calendar"
        ? monthPeriodBounds(funded, monthStart).end
        : shiftDate(resolveNextPayday(paydays.values(), periodStart, funded), -1);
      const periodRows = rows.filter((row) => row.date >= periodStart && row.date <= periodEnd);
      const plannedExpenses: PlannedExpense[] = expenses.filter((expense) => expense.active !== false).map((expense) => ({
          id: expense.id,
          type: expense.expense_type ?? "fixed_recurring",
          amountCents: Math.round(Number(expense.amount) * 100),
          categoryId: expense.category_id,
          day: getDayOfMonth(expense.expense_date),
          active: true,
          matchMode: expense.match_mode ?? "none",
          matchPattern: expense.match_pattern || expense.label,
          amountToleranceCents: expense.amount_tolerance_cents ?? 0,
          dateToleranceDays: expense.date_tolerance_days ?? 2,
          currency: expense.currency || "EUR",
          onceMonth: expense.expense_type === "fixed_once" ? `${expense.expense_date.slice(0, 7)}-01` : null,
        variable: expense.expense_type === "variable" || isVariableSpendCategory({ name: expense.categories?.name ?? "", nameEn: expense.categories?.name_en }),
      }));
      const result = planSummary(plannedExpenses, periodRows, { start: periodStart, end: periodEnd });
      const actual: Record<string, { cents: number; status: string }> = {};
      for (const expense of plannedExpenses) {
        const cents = result.byExpense[expense.id] ?? 0;
        actual[expense.id] = {
          cents,
          status: expenseStatus({
            type: expense.variable ? "variable" : expense.type,
            plannedCents: expense.amountCents,
            actualCents: cents,
            expectedDate: `${funded}-${String(expense.day).padStart(2, "0")}`,
            today,
            matched: cents > 0,
          }),
        };
      }
      setSummary({ fixed: result.fixed, variable: result.variable });
      onActual(actual);
    };
    load().catch(() => undefined);
  }, [userId, expenses, onActual]);

  const row = (title: string, totals: Totals) => {
    const difference = totals.planned - totals.actual;
    return (
      <div>
        <p className="mb-2 text-xs font-semibold text-gray-900 dark:text-white">{title}</p>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <p className="text-[11px] uppercase text-gray-500">{t("planned")}</p>
            <p className="text-sm font-semibold tabular-nums">{formatCents(totals.planned)}</p>
          </div>
          <div>
            <p className="text-[11px] uppercase text-gray-500">{t("actual")}</p>
            <p className="text-sm font-semibold tabular-nums">{formatCents(totals.actual)}</p>
          </div>
          <div>
            <p className="text-[11px] uppercase text-gray-500">{t("difference")}</p>
            <Link href="/budget" className={`text-sm font-semibold tabular-nums ${difference < 0 ? "text-red-400" : "text-flow-primary"}`}>{formatCents(difference)}</Link>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="mb-4 space-y-4 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
      {row(t("fixedExpenses"), summary.fixed)}
      {row(t("variableExpenses"), summary.variable)}
    </div>
  );
}
