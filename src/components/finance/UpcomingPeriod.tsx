"use client";

import { useEffect, useState } from "react";
import { CategoryIcon } from "@/components/finance/categoryIcon";
import { useLocale } from "@/contexts/LocaleContext";
import { getDayOfMonth } from "@/lib/date";
import { upcomingFixedCharges } from "@/lib/finance/budget";
import { formatISODate } from "@/lib/finance/period";
import { fundedPeriodEnd } from "@/lib/finance/paydayTrough";
import { configuredPeriodPayday, monthPeriodBounds, monthStartForRule, paydayByFundedMonth, transactionMonth } from "@/lib/finance/salaryPeriod";
import { formatDayMonth, formatMoney } from "@/lib/i18n/messages";
import { getCategories } from "@/lib/supabase/categories";
import { getExpenses } from "@/lib/supabase/expenses";
import { accountKey } from "@/lib/finance/accounts";
import { accountPaydayRule } from "@/lib/finance/accountPayday";
import { loadMonthStart } from "@/lib/supabase/settings";
import { getTransactions } from "@/lib/supabase/transactions";
import { categoryDisplayName } from "@/lib/transactions/categoryNames";
import { displayMerchant } from "@/lib/transactions/suggestCategory";
import { incomeCategoryIds } from "@/lib/transactions/bankCategories";

export function UpcomingPeriod({ userId, month, accountId }: { userId: string; month: string; accountId: string }) {
  const { locale, t } = useLocale();
  const [rows, setRows] = useState<{ label: string; due: string; amountCents: number }[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const rule = accountPaydayRule(userId, accountId);
      const monthStart = monthStartForRule(await loadMonthStart(userId), rule);
      const bounds = month ? monthPeriodBounds(month, monthStart, rule) : null;
      const [expenses, transactions, categories] = await Promise.all([
        getExpenses(userId),
        getTransactions(userId, bounds ? { start: bounds.start, end: bounds.end } : {}),
        getCategories(userId),
      ]);
      if (cancelled) return;
      const salaryIds = incomeCategoryIds(categories.map((category) => ({ id: category.id, name: category.name, parentId: category.parent_id })));
      const history = transactions.filter((row) => !rule || !accountId || accountKey(row.account_number, row.account_label) === accountId).map((row) => ({
        date: row.transaction_date,
        amountCents: Number(row.amount_cents),
        kind: row.kind,
        categoryId: row.category_id,
        merchant: `${row.normalized_merchant} ${displayMerchant(row.full_label || row.normalized_merchant)}`,
        currency: row.currency || "EUR",
        id: row.id,
      }));
      const paydays = paydayByFundedMonth(history, salaryIds, rule);
      const payday = paydays.get(month) ?? configuredPeriodPayday(paydays, month, rule) ?? bounds?.start ?? `${month}-01`;
      const period = month
        ? {
          start: monthStart === "calendar" ? `${month}-01` : payday,
          end: monthStart === "calendar"
            ? (bounds?.end ?? `${month}-28`)
            : fundedPeriodEnd(paydays, payday, month, rule),
        }
        : { start: "2000-01-01", end: formatISODate(new Date()) };
      const posted = history.filter((row) => !month || transactionMonth(row.date, paydays, monthStart, rule) === month);
      const variableIds = new Set(categories.filter((category) => {
        const name = categoryDisplayName(category);
        return name === "Groceries" || name === "Restaurants" || name === "Tobacco" || name === "Fuel";
      }).map((category) => category.id));
      const charges = (expenses ?? [])
        .filter((expense) => (expense.currency || "EUR") === "EUR")
        .map((expense) => ({
          categoryId: expense.category_id,
          amountCents: Math.round(Number(expense.amount) * 100),
          type: (expense.category_id && variableIds.has(expense.category_id) ? "variable" : (expense.expense_type ?? "fixed_recurring")) as "fixed_recurring" | "fixed_once" | "variable",
          active: expense.active !== false,
          day: getDayOfMonth(expense.expense_date),
          onceMonth: expense.expense_type === "fixed_once" ? `${expense.expense_date.slice(0, 7)}-01` : null,
          label: expense.label,
          matchPattern: expense.match_pattern ?? null,
        }));
      const today = formatISODate(new Date());
      setRows(upcomingFixedCharges(charges, period, today, posted).map((charge) => ({
        label: charge.label,
        due: formatDayMonth(charge.due, locale),
        amountCents: charge.amountCents,
      })));
      setReady(true);
    };
    load().catch(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, month, locale, accountId]);

  if (!ready) return null;
  if (rows.length === 0) return <p className="px-2 py-6 text-center text-sm text-gray-500">{t("noUpcomingPeriod")}</p>;
  return (
    <div className="overflow-hidden rounded-[24px] border border-gray-200 bg-white dark:border-white/10 dark:bg-[#17191F]">
      {rows.map((row, index) => (
        <div key={`${row.due}-${row.label}`} className={`flex items-center gap-3 px-3 py-3 ${index > 0 ? "border-t border-gray-200 dark:border-white/10" : ""}`}>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6D4AFF] text-white">
            <CategoryIcon name={row.label} className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{row.label}</span>
            <span className="block text-xs text-gray-500">{row.due}</span>
          </span>
          <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-[#FF8A9B]">−{formatMoney(row.amountCents, locale)}</span>
        </div>
      ))}
    </div>
  );
}
