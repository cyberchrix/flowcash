"use client";

import { useEffect, useState } from "react";
import { CategoryIcon } from "@/components/finance/categoryIcon";
import { useLocale } from "@/contexts/LocaleContext";
import { upcomingFixedCharges } from "@/lib/finance/budget";
import { formatISODate } from "@/lib/finance/period";
import { fixedChargePeriod } from "@/lib/finance/paydayTrough";
import { chargesFromExpenses } from "@/lib/finance/periodOutlook";
import { monthPeriodBounds, monthStartForRule, paydayByFundedMonth, transactionMonth } from "@/lib/finance/salaryPeriod";
import { formatDayMonth, formatMoney } from "@/lib/i18n/messages";
import { getCategories } from "@/lib/supabase/categories";
import { getFixedExpenses } from "@/lib/supabase/expenses";
import { accountKey } from "@/lib/finance/accounts";
import { accountPaydayRule } from "@/lib/finance/accountPayday";
import { loadMonthStart } from "@/lib/supabase/settings";
import { getTransactions } from "@/lib/supabase/transactions";
import { displayMerchant } from "@/lib/transactions/suggestCategory";
import { incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { categoryDisplayName, isVariableExpenseLabel } from "@/lib/transactions/categoryNames";

export function UpcomingPeriod({ userId, month, accountId, includeSharedCharges }: { userId: string; month: string; accountId: string; includeSharedCharges: boolean }) {
  const { locale, t } = useLocale();
  const [rows, setRows] = useState<{ label: string; due: string; amountCents: number; iconName: string; color: string }[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!includeSharedCharges) return;
    let cancelled = false;
    const load = async () => {
      const rule = accountPaydayRule(userId, accountId);
      const monthStart = monthStartForRule(await loadMonthStart(userId), rule);
      const today = formatISODate(new Date());
      const bounds = monthPeriodBounds(month || today.slice(0, 7), monthStart, rule);
      const [expenses, transactions, categories] = await Promise.all([
        getFixedExpenses(userId),
        getTransactions(userId, bounds),
        getCategories(userId),
      ]);
      if (cancelled) return;
      const salaryIds = incomeCategoryIds(categories.map((category) => ({ id: category.id, name: category.name, parentId: category.parent_id })));
      const history = transactions.filter((row) => !accountId || accountKey(row.account_number, row.account_label) === accountId).map((row) => ({
        date: row.transaction_date,
        amountCents: Number(row.amount_cents),
        kind: row.kind,
        categoryId: row.category_id,
        merchant: `${row.normalized_merchant} ${displayMerchant(row.full_label || row.normalized_merchant)}`,
        currency: row.currency || "EUR",
        id: row.id,
      }));
      const paydays = paydayByFundedMonth(history, salaryIds, rule);
      const activeMonth = month || transactionMonth(today, paydays, monthStart, rule);
      const period = fixedChargePeriod(activeMonth, monthStart, paydays, rule);
      const posted = history.filter((row) => row.currency === "EUR"
        && row.date <= today && transactionMonth(row.date, paydays, monthStart, rule) === activeMonth);
      const charges = chargesFromExpenses(expenses);
      setRows(upcomingFixedCharges(charges, period, today, posted)
        .filter(({ label }) => !isVariableExpenseLabel(label))
        .map((charge) => {
          const category = categories.find((item) => item.id === charge.categoryId);
          return {
            label: charge.label,
            due: formatDayMonth(charge.due, locale),
            amountCents: charge.amountCents,
            iconName: category ? `${category.name} ${categoryDisplayName(category)}` : charge.label,
            color: category?.color ?? "#6D4AFF",
          };
        }));
      setReady(true);
    };
    load().catch(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, month, locale, accountId, includeSharedCharges]);

  if (includeSharedCharges && !ready) return null;
  if (!includeSharedCharges || rows.length === 0) return <p className="px-2 py-6 text-center text-sm text-gray-500">{t("noUpcomingPeriod")}</p>;
  return (
    <div className="overflow-hidden rounded-[24px] border border-gray-200 bg-white dark:border-white/10 dark:bg-[#17191F]">
      {rows.map((row, index) => (
        <div key={`${row.due}-${row.label}`} className={`flex items-center gap-3 px-3 py-3 ${index > 0 ? "border-t border-gray-200 dark:border-white/10" : ""}`}>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: row.color }}>
            <CategoryIcon name={row.iconName} className="h-5 w-5" />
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
