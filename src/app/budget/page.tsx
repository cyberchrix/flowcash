"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { LoadingScreen } from "@/components/LoadingScreen";
import { BottomNav } from "@/components/BottomNav";
import { CategoryIcon } from "@/components/finance/categoryIcon";
import { BudgetThresholdManager } from "@/components/finance/BudgetThresholdManager";
import { BudgetAverageLabel } from "@/components/finance/BudgetAverageLabel";
import { PeriodControls, ProgressBar } from "@/components/finance/PeriodControls";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/contexts/ToastContext";
import { useLocale } from "@/contexts/LocaleContext";
import { useDiscreet } from "@/hooks/useDiscreet";
import { getDayOfMonth } from "@/lib/date";
import { getCategories } from "@/lib/supabase/categories";
import { getExpenses } from "@/lib/supabase/expenses";
import { duplicateBudgets, getCategoryBudgets, saveCategoryBudget } from "@/lib/supabase/budgets";
import { ensureTransactionSync, getTransactions } from "@/lib/supabase/transactions";
import { categorizeWithModel } from "@/lib/transactions/categorizeWithModel";
import { bankParentIds, categoryRoot, incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { categoryBankLabel, categoryDisplayName } from "@/lib/transactions/categoryNames";
import { formatDayMonth, formatMoney } from "@/lib/i18n/messages";
import { displayMerchant } from "@/lib/transactions/suggestCategory";
import { MonthStart, paydayByFundedMonth, transactionMonth } from "@/lib/finance/salaryPeriod";
import { loadMonthStart } from "@/lib/supabase/settings";
import { openingHistoryStart } from "@/lib/finance/openingBalance";
import { budgetForMonth, budgetStatus, categoryAllowanceCents, consumedPercent, fixedPlannedCents, legacyVariableLimits, PlannedCharge } from "@/lib/finance/budget";
import { buildInsights } from "@/lib/finance/insights";
import { spendingPace } from "@/lib/finance/pace";
import { invalidateBudgetCache, readBudgetCache, writeBudgetCache } from "@/lib/finance/budgetCache";
import { formatISODate, formatPeriodLabel, inclusiveDays, monthsTouched, rangeFor, shiftAnchor } from "@/lib/finance/period";
import { budgetAverageMonths, budgetHistoricalAverage, spendByCategory, SpendingTransaction, totalsFor } from "@/lib/finance/spending";

export const dynamic = "force-dynamic";

type CategoryRow = { id: string; name: string; nameEn: string | null; nameFr: string | null; color: string; parentId: string | null };

function toCategoryRows(rows: { id: string; name: string; name_en?: string | null; name_fr?: string | null; color: string; parent_id?: string | null }[]): CategoryRow[] {
  return rows.map((category) => ({ id: category.id, name: category.name, nameEn: category.name_en ?? null, nameFr: category.name_fr ?? null, color: category.color, parentId: category.parent_id ?? null }));
}
type TodayRow = {
  id: string;
  label: string;
  amountCents: number;
  kind: SpendingTransaction["kind"];
  categoryId: string | null;
};
type BudgetSnapshot = {
  categories: CategoryRow[];
  transactions: SpendingTransaction[];
  history: SpendingTransaction[];
  legacyLimits: ReturnType<typeof legacyVariableLimits>;
  today: TodayRow[];
  budgets: Awaited<ReturnType<typeof getCategoryBudgets>>;
  charges: PlannedCharge[];
};

export default function BudgetPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { showError } = useToast();
  const { locale, t } = useLocale();
  const categoryName = (category: CategoryRow) => locale === "fr" ? categoryBankLabel(category) || category.name : categoryDisplayName(category);
  const money = (cents: number) => formatMoney(cents, locale);
  useDiscreet();
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [transactions, setTransactions] = useState<SpendingTransaction[]>([]);
  const [history, setHistory] = useState<SpendingTransaction[]>([]);
  const [legacyLimits, setLegacyLimits] = useState<ReturnType<typeof legacyVariableLimits>>([]);
  const [todayRows, setTodayRows] = useState<TodayRow[]>([]);
  const [budgets, setBudgets] = useState<Awaited<ReturnType<typeof getCategoryBudgets>>>([]);
  const [charges, setCharges] = useState<PlannedCharge[]>([]);
  const [anchor, setAnchor] = useState(() => formatISODate(new Date()));
  const [loading, setLoading] = useState(true);
  const [monthStart, setMonthStart] = useState<MonthStart>("salary");
  const [shownKey, setShownKey] = useState("");
  const [managing, setManaging] = useState(false);
  const request = useRef(0);
  const currency = "EUR";

  useEffect(() => {
    if (!authLoading && !user) router.push("/auth");
  }, [user, authLoading, router]);

  const range = rangeFor("month", anchor, 1);
  const monthKey = range.start.slice(0, 7);
  const month = `${monthKey}-01`;
  const calendarMonth = formatISODate(new Date()).slice(0, 7);
  const averageBefore = month.slice(0, 7) < calendarMonth ? month.slice(0, 7) : calendarMonth;
  const snapshotKey = (mode: MonthStart) => `${user?.id ?? ""}:${range.start}:${range.end}:${mode}:today`;

  const applySnapshot = (snapshot: BudgetSnapshot, key: string) => {
    setCategories(snapshot.categories);
    setBudgets(snapshot.budgets);
    setCharges(snapshot.charges);
    setTransactions(snapshot.transactions);
    setHistory(snapshot.history);
    setLegacyLimits(snapshot.legacyLimits);
    setTodayRows(snapshot.today ?? []);
    setShownKey(key);
  };

  const load = async () => {
    if (!user) return;
    const id = ++request.current;
    try {
      const today = formatISODate(new Date());
      const monthStart = await loadMonthStart(user.id);
      if (id !== request.current) return;
      const cacheKey = snapshotKey(monthStart);
      const cached = readBudgetCache<BudgetSnapshot>(cacheKey);
      setMonthStart(monthStart);
      if (cached) applySnapshot(cached, cacheKey);
      setLoading(!cached);
      const [categoryRows, budgetRows, expenseRows, todaySource] = await Promise.all([
        getCategories(user.id),
        getCategoryBudgets(user.id, currency),
        getExpenses(user.id),
        getTransactions(user.id, { start: today, end: today }),
      ]);
      const historyStart = openingHistoryStart(range.start.slice(0, 7));
      const averageStart = shiftAnchor("month", `${averageBefore}-01`, -budgetAverageMonths);
      const inAverageWindow = (row: SpendingTransaction) => row.date >= averageStart && row.date < `${averageBefore}-01`;
      const fetchStart = averageStart < historyStart ? averageStart : historyStart;
      const transactionRows = await getTransactions(user.id, { start: fetchStart, end: range.end });
      const salaryCategoryIds = incomeCategoryIds(toCategoryRows(categoryRows));
      const toSpending = (row: (typeof transactionRows)[number]) => ({
        id: row.id,
        date: row.transaction_date,
        amountCents: Number(row.amount_cents),
        kind: row.kind,
        categoryId: row.category_id,
        merchant: row.normalized_merchant,
        currency: row.currency || "EUR",
      });
      const toToday = (row: (typeof todaySource)[number]): TodayRow => ({
        id: row.id,
        label: row.full_label || row.normalized_merchant,
        amountCents: Number(row.amount_cents),
        kind: row.kind,
        categoryId: row.category_id,
      });
      const fullHistory = transactionRows.map(toSpending);
      const spendingRows = fullHistory.filter((row) => row.date >= historyStart);
      const paydays = paydayByFundedMonth(spendingRows, salaryCategoryIds);
      const snapshot: BudgetSnapshot = {
        categories: toCategoryRows(categoryRows),
        budgets: budgetRows,
        history: fullHistory.filter(inAverageWindow),
        legacyLimits: legacyVariableLimits(expenseRows ?? [], currency),
        charges: expenseRows
          .filter((expense) => (expense.currency || "EUR") === currency)
          .map((expense) => ({
            categoryId: expense.category_id,
            amountCents: Math.round(Number(expense.amount) * 100),
            type: expense.expense_type ?? "fixed_recurring",
            active: expense.active !== false,
            day: getDayOfMonth(expense.expense_date),
            onceMonth: expense.expense_type === "fixed_once" ? `${expense.expense_date.slice(0, 7)}-01` : null,
            recurrenceMonths: expense.recurrence_months,
            recurrenceAnchor: expense.recurrence_anchor_month,
          })),
        transactions: spendingRows.filter(({ date }) => transactionMonth(date, paydays, monthStart) === monthKey),
        today: todaySource.map(toToday),
      };
      if (id !== request.current) return;
      writeBudgetCache(cacheKey, snapshot);
      applySnapshot(snapshot, cacheKey);
      setLoading(false);
      const synced = await ensureTransactionSync(user);
      const model = await categorizeWithModel();
      if (id !== request.current) return;
      if (model.updated + synced > 0) {
        const [freshCategories, freshRows, freshToday] = await Promise.all([
          getCategories(user.id),
          getTransactions(user.id, { start: fetchStart, end: range.end }),
          getTransactions(user.id, { start: today, end: today }),
        ]);
        if (id !== request.current) return;
        const freshSalaryIds = incomeCategoryIds(toCategoryRows(freshCategories));
        const freshHistory = freshRows.map(toSpending);
        const freshSpending = freshHistory.filter((row) => row.date >= historyStart);
        const freshPaydays = paydayByFundedMonth(freshSpending, freshSalaryIds);
        const fresh = {
          ...snapshot,
          history: freshHistory.filter(inAverageWindow),
          categories: toCategoryRows(freshCategories),
          transactions: freshSpending.filter(({ date }) => transactionMonth(date, freshPaydays, monthStart) === monthKey),
          today: freshToday.map(toToday),
        };
        writeBudgetCache(cacheKey, fresh);
        applySnapshot(fresh, cacheKey);
      }
    } catch {
      if (id === request.current) showError(t("budgetLoadError"));
    } finally {
      if (id === request.current) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, anchor]);

  const ready = shownKey === snapshotKey(monthStart);
  const visibleTransactions = ready ? transactions : [];
  const parentById = useMemo(() => new Map(categories.map((category) => [category.id, category.parentId])), [categories]);
  const averages = useMemo(() => new Map(categories.map(({ id }) => {
    const categoryIds = categories.filter((category) => category.id === id || categoryRoot(category.id, parentById) === id).map((category) => category.id);
    return [id, budgetHistoricalAverage(history, currency, averageBefore, categoryIds)];
  })), [categories, history, averageBefore, parentById]);
  const parents = useMemo(
    () => bankParentIds(categories, [
      ...visibleTransactions.flatMap((transaction) => transaction.categoryId ? [transaction.categoryId] : []),
      ...budgets.filter((budget) => budget.active).map((budget) => budget.category_id),
    ]),
    [categories, visibleTransactions, budgets]
  );
  const monthBudgets = useMemo(
    () => budgets.map((budget) => ({
      categoryId: budget.category_id,
      month: budget.effective_month,
      amountCents: Number(budget.amount_cents),
      active: budget.active,
      forecast: budget.forecast,
      source: budget,
    })),
    [budgets]
  );
  const periodMonths = monthsTouched(range);
  const configuredIds = new Set<string>();
  const currentBudgets = categories.flatMap(({ id }) => {
    const records = monthBudgets.filter((budget) => budget.categoryId === id);
    if (periodMonths.some((periodMonth) => budgetForMonth(records, periodMonth))) configuredIds.add(id);
    const current = budgetForMonth(records, month);
    return current ? [current.source] : [];
  });
  const currentBudgetIds = new Set(currentBudgets.map((budget) => budget.category_id));
  const recoverableLimits = legacyLimits.filter(({ categoryId }) => parentById.has(categoryId) && !currentBudgetIds.has(categoryId));
  const planned = fixedPlannedCents(charges, range);
  const budgetCents = categoryAllowanceCents(monthBudgets, range, parentById) + planned.cents;
  const byCategory = spendByCategory(visibleTransactions, currency);
  const spendByParent = new Map<string, number>();
  for (const [categoryId, amount] of byCategory) {
    const root = categoryRoot(categoryId, parentById);
    if (!root) continue;
    spendByParent.set(root, (spendByParent.get(root) ?? 0) + amount);
  }
  const plannedByParent = new Map<string, number>();
  for (const [categoryId, amount] of planned.byCategory) {
    const root = categoryRoot(categoryId, parentById);
    if (!root || !parents.has(root)) continue;
    plannedByParent.set(root, (plannedByParent.get(root) ?? 0) + amount);
  }
  const incomeIds = incomeCategoryIds(categories);
  const categoryCards = categories.flatMap((category) => {
    if (incomeIds.has(category.id)) return [];
    const categoryBudgets = monthBudgets.filter((budget) =>
      budget.categoryId === category.id || (!category.parentId && categoryRoot(budget.categoryId, parentById) === category.id)
    );
    const configured = categoryBudgets.some((budget) => configuredIds.has(budget.categoryId));
    const spentCents = (category.parentId ? byCategory : spendByParent).get(category.id) ?? 0;
    if (!configured && (!parents.has(category.id) || spentCents <= 0)) return [];
    const variableCents = categoryAllowanceCents(categoryBudgets, range, parentById);
    const fixedCents = (category.parentId ? planned.byCategory : plannedByParent).get(category.id) ?? 0;
    const limitCents = variableCents + fixedCents;
    return [{ category, spentCents, budgetCents: limitCents > 0 || configured ? limitCents : null }];
  }).sort((left, right) => right.spentCents - left.spentCents);
  const incomeByParent = new Map<string, number>();
  for (const transaction of visibleTransactions) {
    if (transaction.kind !== "income" || transaction.currency !== currency || transaction.amountCents <= 0) continue;
    const root = categoryRoot(transaction.categoryId, parentById);
    if (!root) continue;
    incomeByParent.set(root, (incomeByParent.get(root) ?? 0) + transaction.amountCents);
  }
  const expenseSlices = rankedCategorySlices(spendByParent, categories, categoryName, (category) => !incomeIds.has(category.id));
  const incomeSlices = rankedCategorySlices(incomeByParent, categories, categoryName, () => true);
  const periodTotals = totalsFor(visibleTransactions, currency);
  const spent = periodTotals.netSpend;
  const elapsed = Math.min(inclusiveDays(range.start, formatISODate(new Date()) < range.end ? formatISODate(new Date()) : range.end), inclusiveDays(range.start, range.end));
  const elapsedRatio = inclusiveDays(range.start, range.end) === 0 ? 0 : Math.max(elapsed, 0) / inclusiveDays(range.start, range.end);
  const coverage = visibleTransactions.reduce<string | null>((latest, transaction) => (
    !latest || transaction.date > latest ? transaction.date : latest
  ), null);
  const pace = spendingPace({
    budgetCents: budgetCents || null,
    spentCents: spent,
    daysInPeriod: inclusiveDays(range.start, range.end),
    elapsedDays: anchor > formatISODate(new Date()) ? 0 : elapsed,
    forecast: "variable",
    coverageDate: coverage,
    periodEnd: range.end,
  });
  const insights = buildInsights({
    spentCents: spent,
    previousSpentCents: null,
    budgetCents: budgetCents || null,
    status: budgetStatus(spent, budgetCents || null, elapsedRatio),
    pace,
    comparisonLabel: t("budgetPreviousPeriod"),
    locale,
  });

  const updateBudgets = async <T,>(ownerId: string, operation: () => Promise<T>): Promise<T> => {
    const id = ++request.current;
    invalidateBudgetCache();
    try {
      return await operation();
    } finally {
      const current = await getCategoryBudgets(ownerId, currency);
      if (id === request.current) setBudgets(current);
    }
  };

  if (authLoading || loading) {
    return <LoadingScreen />;
  }
  if (!user) return null;

  return (
    <div className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-flowBg px-4 dark:bg-transparent lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none">
      <Header />
      <main className="min-h-0 flex-1 space-y-3 overflow-y-auto pb-[calc(6.25rem+env(safe-area-inset-bottom))] pt-[var(--availo-header)] lg:pb-4">
        <PeriodControls
          label={formatPeriodLabel("month", anchor, 1, locale)}
          unit="month"
          month={anchor.slice(0, 7)}
          onMonth={(value) => setAnchor(`${value}-01`)}
          showUnits={false}
          onPrevious={() => setAnchor(shiftAnchor("month", anchor, -1, 1))}
          onNext={() => setAnchor(shiftAnchor("month", anchor, 1, 1))}
        />

        <section className="grid grid-cols-2 gap-3">
          <FlowSplitCard
            title={t("spent")}
            amount={ready ? money(spent) : "—"}
            amountClass="text-gray-900 dark:text-white"
            total={ready ? spent : 0}
            slices={expenseSlices}
            month={month.slice(0, 7)}
          />
          <FlowSplitCard
            title={t("income")}
            amount={ready ? money(periodTotals.income) : "—"}
            amountClass="text-[#34D399]"
            total={ready ? periodTotals.income : 0}
            slices={incomeSlices}
            month={month.slice(0, 7)}
          />
        </section>

        <section>
          <h2 className="px-1 text-base font-semibold text-gray-900 dark:text-white">{t("budgetToday")}</h2>
          {!ready ? null : todayRows.length === 0 ? (
            <p className="mt-2 px-1 text-sm text-gray-500">{t("budgetNothingToday")}</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {todayRows.map((row) => {
                const category = categories.find((item) => item.id === row.categoryId);
                const amount = row.kind === "expense" ? -row.amountCents : row.amountCents;
                const content = (
                  <>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${category?.color ?? "#A1A1A1"}22`, color: category?.color ?? "#A1A1A1" }}>
                      <CategoryIcon name={category?.name ?? "Other"} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{displayMerchant(row.label)}</span>
                      <span className="block text-xs text-gray-500">{category ? categoryName(category) : t("uncategorized")}</span>
                    </span>
                    <span className={`text-sm font-semibold tabular-nums ${row.kind === "income" ? "text-[#34D399]" : "text-gray-900 dark:text-white"}`}>{money(amount)}</span>
                  </>
                );
                const className = "flex items-center gap-3 rounded-2xl border border-gray-200 bg-white px-3 py-3 dark:border-transparent dark:bg-white/5";
                return (
                  <li key={row.id}>
                    {category ? (
                      <Link href={`/budget/${categoryRoot(category.id, parentById) ?? category.id}?month=${formatISODate(new Date()).slice(0, 7)}`} className={className}>{content}</Link>
                    ) : (
                      <div className={className}>{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div id="category-budgets" className="flex items-center justify-between px-1">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">{t("budgetByCategory")}</h2>
          <button type="button" aria-haspopup="dialog" disabled={!ready} onClick={() => setManaging(true)} className="min-h-11 text-sm font-medium text-flow-primary disabled:opacity-50">{t("budgetThresholdManage")}</button>
        </div>

        {ready && <div className="grid grid-cols-2 gap-3">{categoryCards.map(({ category, spentCents: categorySpend, budgetCents }) => {
          const categoryPercent = consumedPercent(categorySpend, budgetCents);
          const status = budgetStatus(categorySpend, budgetCents, elapsedRatio);
          const bar = status === "over" ? "#FB7185" : category.color;
          return (
            <Link
              key={category.id}
              href={`/budget/${category.id}?month=${month.slice(0, 7)}`}
              className="flex min-h-36 flex-col rounded-3xl border border-gray-200 bg-white px-3 py-3 dark:border-transparent dark:bg-white/5"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-2xl" style={{ backgroundColor: `${category.color}22`, color: category.color }}>
                <CategoryIcon name={category.name} className="h-5 w-5" />
              </span>
              <p className="mt-2 truncate text-sm font-medium text-gray-900 dark:text-white">{categoryName(category)}</p>
              <p className={`mt-1 text-base font-semibold tabular-nums ${status === "over" ? "text-[#FB7185]" : "text-gray-900 dark:text-white"}`}>{money(categorySpend)}</p>
              <p className="text-[11px] text-gray-500">{budgetCents == null ? t("budgetNoBudget") : t("ofPlanned", { amount: money(budgetCents) })}</p>
              <BudgetAverageLabel average={averages.get(category.id) ?? null} />
              <div className="mt-2"><ProgressBar value={categoryPercent ?? 0} color={bar} /></div>
              <p className={`mt-2 text-[11px] leading-snug ${status === "over" ? "text-[#FB7185]" : "text-[#34D399]"}`}>
                {budgetCents == null ? t("budgetNotConfigured") : categorySpend > budgetCents
                  ? t("budgetOverBy", { amount: money(categorySpend - budgetCents) })
                  : t("budgetAmountLeft", { amount: money(budgetCents - categorySpend) })}
              </p>
            </Link>
          );
        })}</div>}

        <section className="rounded-3xl border border-gray-200 bg-white px-5 py-4 dark:border-transparent dark:bg-white/5">
          <p className="text-[11px] font-semibold uppercase text-gray-500">{t("budgetPace")}</p>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
            {pace.estimate ? t("budgetProjectedAmount", { amount: money(pace.projectedCents ?? 0) }) : t("budgetFixedPace")}
            {pace.coverageLimited && coverage ? ` ${t("budgetPaceCoverage", { date: formatDayMonth(coverage, locale) })}` : ""}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-gray-50 p-3 dark:bg-white/5">
              <p className="text-[11px] text-gray-500">{t("budgetProjectedSpending")}</p>
              <p className="font-semibold tabular-nums text-gray-900 dark:text-white">{pace.projectedCents == null ? "—" : money(pace.projectedCents)}</p>
            </div>
            <div className="rounded-2xl bg-gray-50 p-3 dark:bg-white/5">
              <p className="text-[11px] text-gray-500">{t("budgetRemainingPerDay")}</p>
              <p className="font-semibold tabular-nums text-gray-900 dark:text-white">{pace.remainingPerDayCents == null ? "—" : money(pace.remainingPerDayCents)}</p>
            </div>
          </div>
          {insights.map((insight) => (
            <p key={insight.id} className="mt-2 text-xs text-gray-600 dark:text-gray-300">{insight.text}</p>
          ))}
        </section>
      </main>
      <BottomNav />

      {managing && (
        <BudgetThresholdManager
          key={month}
          month={monthKey}
          categories={categories}
          budgets={currentBudgets}
          averageFor={(id) => averages.get(id) ?? null}
          onClose={() => setManaging(false)}
          onSave={(categoryId, amountCents, existing) => updateBudgets(user.id, () => saveCategoryBudget({
            userId: user.id, categoryId, amountCents, currency, effectiveMonth: month,
            active: existing?.active, forecast: existing?.forecast,
          }))}
          onDelete={async (budgetId) => {
            const budget = currentBudgets.find(({ id }) => id === budgetId);
            if (!budget) return;
            await updateBudgets(user.id, () => saveCategoryBudget({
              userId: user.id, categoryId: budget.category_id, amountCents: budget.amount_cents,
              currency, effectiveMonth: month, active: false, forecast: budget.forecast,
            }));
          }}
          onCopy={() => updateBudgets(user.id, () => duplicateBudgets(user.id, shiftAnchor("month", month, -1), month, currency))}
          onImportLegacy={recoverableLimits.length ? () => updateBudgets(user.id, async () => {
            for (const { categoryId, amountCents } of recoverableLimits) {
              await saveCategoryBudget({ userId: user.id, categoryId, amountCents, currency, effectiveMonth: month, keepExisting: true });
            }
          }) : undefined}
        />
      )}
    </div>
  );
}

type FlowSlice = { id: string; name: string; color: string; amount: number };

function rankedCategorySlices(
  totals: Map<string, number>,
  categories: CategoryRow[],
  categoryName: (category: CategoryRow) => string,
  include: (category: CategoryRow) => boolean,
) {
  return [...totals.entries()]
    .filter(([, amount]) => amount > 0)
    .flatMap(([id, amount]) => {
      const category = categories.find((item) => item.id === id);
      if (!category || !include(category)) return [];
      return [{ id, name: categoryName(category), color: category.color, amount }];
    })
    .sort((left, right) => right.amount - left.amount);
}

function FlowSplitCard({
  title,
  amount,
  amountClass,
  total,
  slices,
  month,
}: {
  title: string;
  amount: string;
  amountClass: string;
  total: number;
  slices: FlowSlice[];
  month: string;
}) {
  const { locale, t } = useLocale();
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const gap = slices.length > 1 ? 3 : 0;
  let cursor = 0;
  const arcs = total > 0 ? slices.map((slice) => {
    const length = Math.max((slice.amount / total) * circumference - gap, 0);
    const arc = { color: slice.color, length, offset: cursor };
    cursor += length + gap;
    return arc;
  }) : [];

  return (
    <article className="rounded-3xl border border-gray-200 bg-white px-3 py-3 dark:border-transparent dark:bg-white/5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</h2>
      <div className="relative mx-auto mt-2 aspect-square w-full">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={radius} fill="none" className="stroke-gray-100 dark:stroke-white/10" strokeWidth="8" />
          {arcs.map((arc, index) => (
            <circle
              key={`${arc.color}-${index}`}
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke={arc.color}
              strokeWidth="8"
              strokeDasharray={`${arc.length} ${circumference}`}
              strokeDashoffset={-arc.offset}
            />
          ))}
        </svg>
        <div className="absolute inset-[18%] flex items-center justify-center px-0.5 text-center">
          <p className={`whitespace-nowrap text-xl font-bold leading-none tracking-tight tabular-nums ${amountClass}`}>{amount}</p>
        </div>
      </div>
      <ul className="mt-2 space-y-1.5">
        {slices.slice(0, 3).map((slice) => (
          <li key={slice.id}>
            <Link href={`/budget/${slice.id}?month=${month}`} className="flex items-center gap-1.5 text-[11px]">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} />
              <span className="min-w-0 flex-1 truncate text-gray-700 dark:text-gray-300">{slice.name}</span>
              <span className={`shrink-0 font-medium tabular-nums ${amountClass}`}>{formatMoney(slice.amount, locale)}</span>
            </Link>
          </li>
        ))}
        {slices.length === 0 && <li className="text-[11px] text-gray-500">{t("budgetNothingThisPeriod")}</li>}
      </ul>
    </article>
  );
}
