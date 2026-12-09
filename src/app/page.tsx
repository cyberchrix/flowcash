"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AdjustmentsHorizontalIcon, ChartPieIcon, ListBulletIcon } from "@heroicons/react/24/outline";
import { Header } from "@/components/Header";
import { LoadingScreen } from "@/components/LoadingScreen";
import { BottomNav } from "@/components/BottomNav";
import { Odometer } from "@/components/finance/Odometer";
import { ForecastPopup } from "@/components/finance/ForecastPopup";
import { AccountBalanceCard } from "@/components/finance/AccountBalanceCard";
import { accountChoiceKey, accountKey, accountName, collectAccounts, rememberAccounts, settleAccounts } from "@/lib/finance/accounts";
import { useAccountChoice } from "@/hooks/useAccountChoice";
import { PeriodAlertCard } from "@/components/finance/PeriodAlertCard";
import { CategoryDonutCard } from "@/components/finance/CategoryDonutCard";
import { OperationsCard } from "@/components/finance/OperationsCard";
import { MonthLedgerCard } from "@/components/finance/MonthLedgerCard";
import { ColumnBar, CategoryRing, ShareBar } from "@/components/finance/ShareBar";
import { SavingsChart } from "@/components/finance/SavingsChart";
import { CategoryIcon } from "@/components/finance/categoryIcon";
import { ChartRange } from "@/components/finance/ChartRange";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/contexts/ToastContext";
import { getDayOfMonth } from "@/lib/date";
import { getCategories } from "@/lib/supabase/categories";
import { getCategoryBudgets } from "@/lib/supabase/budgets";
import { getExpenses } from "@/lib/supabase/expenses";
import { deleteMonthOpening, getMonthOpenings, saveMonthOpening } from "@/lib/supabase/openings";
import { loadCategoryView, loadHomeWidgets, loadMonthStart, saveCategoryView, saveHomeWidgets, storedHomeLayout } from "@/lib/supabase/settings";
import { HOME_WIDGET_LABEL, HomeWidget, visibleHomeWidgets } from "@/lib/finance/homeWidgets";
import { ensureTransactionSync, getTransactions, loadLatestImportAt, updateTransactionCategory } from "@/lib/supabase/transactions";
import { CategoryPicker, type PickerCategory } from "@/components/transactions/CategoryPicker";
import { categorizeWithModel } from "@/lib/transactions/categorizeWithModel";
import { fixedChargeStatus, fixedPlannedCents, PlannedCharge, proratedAllowance } from "@/lib/finance/budget";
import { percentChange } from "@/lib/finance/insights";
import { invalidateBudgetCache } from "@/lib/finance/budgetCache";
import { ASSISTANT_FORECAST_KEY } from "@/lib/finance/assistantSource";
import { accountBalance } from "@/lib/finance/accountBalance";
import { clipForecastDays, forecastStats, type ForecastOperation } from "@/lib/finance/forecastView";
import { periodAlert } from "@/lib/finance/periodAlert";
import { paydayTrough, fundedPeriodEnd, spreadRemainder } from "@/lib/finance/paydayTrough";
import { monthLedger } from "@/lib/finance/monthLedger";
import { variableForecast, variableSpendingTrend } from "@/lib/finance/variableForecast";
import { categoryDonut } from "@/lib/finance/categoryDonut";
import { monthFlowsFromTransactions, openingBalanceCents, parseOpeningInput, salaryLeftCents } from "@/lib/finance/openingBalance";
import { formatISODate, inclusiveDays, PeriodUnit, rangeFor, shiftAnchor, shiftDate } from "@/lib/finance/period";
import { accountPaydayRule } from "@/lib/finance/accountPayday";
import { configuredPeriodPayday, monthStartForRule, MonthStart, paydayByFundedMonth, salaryFetchStart, transactionMonth } from "@/lib/finance/salaryPeriod";
import { categoryAverageMonths, operationCountByCategory, savingsByMonth, spendByCategory, SpendingTransaction, totalsFor } from "@/lib/finance/spending";
import { bankParentIds, incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { categoryDisplayName } from "@/lib/transactions/categoryNames";
import { displayMerchant } from "@/lib/transactions/suggestCategory";
import { useLocale } from "@/contexts/LocaleContext";
import { useDiscreet } from "@/hooks/useDiscreet";
import { discreetAmounts, HIDDEN_AMOUNT } from "@/lib/discreet";
import { formatDayMonth, formatLongDayMonth, formatMoney, formatMonthLabel, formatMonthName, formatNumericDayMonth, formatShortMonth } from "@/lib/i18n/messages";

export const dynamic = "force-dynamic";

type CategoryRow = PickerCategory;
type HistoryRow = SpendingTransaction & { name: string; accountId: string; accountName: string };

function toHistoryRow(row: { id: string; transaction_date: string; amount_cents: number | string; kind: HistoryRow["kind"]; category_id: string | null; normalized_merchant: string; full_label: string; currency?: string | null; account_number: string | null; account_label: string | null }): HistoryRow {
  return {
    id: row.id,
    date: row.transaction_date,
    amountCents: Number(row.amount_cents),
    kind: row.kind,
    categoryId: row.category_id,
    merchant: row.normalized_merchant,
    name: displayMerchant(row.full_label || row.normalized_merchant),
    currency: row.currency || "EUR",
    accountId: accountKey(row.account_number, row.account_label),
    accountName: accountName(row.account_number, row.account_label),
  };
}

function isVariableSpendCategory(category: { name: string; nameEn?: string | null; name_en?: string | null }) {
  const name = categoryDisplayName(category);
  return name === "Groceries" || name === "Restaurants" || name === "Tobacco" || name === "Fuel";
}

function synthesisCategoryHref(month: string, selected: string, others: string[]) {
  const ids = (selected === "others" ? others : [selected]).map((id) => id === "none" ? "uncategorized" : id);
  const params = new URLSearchParams({ month, categories: ids.join(","), source: "synthesis" });
  return `/transactions?${params}`;
}

function monthKeysBetween(start: string, end: string) {
  const keys: string[] = [];
  let cursor = start <= end ? start : end;
  const last = start <= end ? end : start;
  while (cursor <= last && keys.length < 36) {
    keys.push(cursor);
    cursor = shiftAnchor("month", `${cursor}-01`, 1, 1).slice(0, 7);
  }
  return keys;
}

export default function AnalyticsPage() {
  const { user, loading: authLoading } = useAuth();
  const { showError } = useToast();
  const { locale, t } = useLocale();
  useDiscreet();
  const router = useRouter();
  const onCharts = usePathname() === "/charts";
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [editingTransaction, setEditingTransaction] = useState<HistoryRow | null>(null);
  const [savingTransactionCategory, setSavingTransactionCategory] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [budgets, setBudgets] = useState<Awaited<ReturnType<typeof getCategoryBudgets>>>([]);
  const [charges, setCharges] = useState<PlannedCharge[]>([]);
  const [openings, setOpenings] = useState<Record<string, number>>({});
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [balanceDraft, setBalanceDraft] = useState("");
  const [savingBalance, setSavingBalance] = useState(false);
  const [averageCategoryId, setAverageCategoryId] = useState<string | null>(null);
  const [upcomingOpen, setUpcomingOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [defaultMonthStart, setMonthStart] = useState<MonthStart>("salary");
  const [categoryView, setCategoryView] = useState<"bars" | "rings">("bars");
  const [savingCategoryView, setSavingCategoryView] = useState(false);
  const [widgetLayout, setWidgetLayout] = useState(storedHomeLayout);
  const [widgetsReady, setWidgetsReady] = useState(false);
  const [savingWidgets, setSavingWidgets] = useState(false);
  const widgetBoard = onCharts ? widgetLayout.charts : widgetLayout;
  const widgetOrder = useMemo(() => visibleHomeWidgets(widgetBoard), [widgetBoard]);
  const wideWidgets = widgetBoard.wide;
  const [opsTab, setOpsTab] = useState<"posted" | "upcoming">("posted");
  const [spendFilter, setSpendFilter] = useState<string | null>(null);
  const [chartRange, setChartRange] = useState<{ start: string; end: string } | null>(null);
  const [chartYear, setChartYear] = useState<number | null>(null);
  const [balanceMonth, setBalanceMonth] = useState("");
  const [balanceBaseline, setBalanceBaseline] = useState(0);
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const balanceFolded = useRef(false);
  const [balanceCollapsed, setBalanceCollapsed] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const balanceStickyRef = useRef<HTMLDivElement>(null);
  const balancingScroll = useRef(false);
  const keepCollapsed = useRef(false);
  const wheelX = useRef(0);
  const swipeLock = useRef(0);
  const unit: PeriodUnit = "month";
  const [anchor, setAnchor] = useState(() => formatISODate(new Date()));
  const [forecastOpen, setForecastOpen] = useState(false);
  const [assistantForecastMonth, setAssistantForecastMonth] = useState<string | null>(null);
  const [anchorReady, setAnchorReady] = useState(false);
  const initialPaydayAnchor = useRef(true);
  const [loading, setLoading] = useState(true);
  const currency = "EUR";

  useEffect(() => {
    if (!authLoading && !user) router.push("/auth");
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user) return;
    loadLatestImportAt(user.id).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    const stored = sessionStorage.getItem("availo.analytics-month");
    if (stored && /^\d{4}-\d{2}-\d{2}$/.test(stored)) {
      initialPaydayAnchor.current = false;
      setAnchor(stored);
    }
    setAnchorReady(true);
  }, []);

  useEffect(() => {
    if (!anchorReady) return;
    sessionStorage.setItem("availo.analytics-month", anchor);
  }, [anchor, anchorReady]);

  useEffect(() => {
    if (onCharts || !user || !anchorReady) return;
    const openAssistantForecast = () => {
      const raw = sessionStorage.getItem(ASSISTANT_FORECAST_KEY);
      if (!raw) return;
      sessionStorage.removeItem(ASSISTANT_FORECAST_KEY);
      try {
        const requested = JSON.parse(raw) as { userId?: string; month?: string };
        if (requested.userId !== user.id || !requested.month || !/^\d{4}-\d{2}$/.test(requested.month)) return;
        initialPaydayAnchor.current = false;
        setAssistantForecastMonth(requested.month);
        setAnchor(`${requested.month}-01`);
      } catch {
        // Ignore an invalid navigation request.
      }
    };
    openAssistantForecast();
    window.addEventListener(ASSISTANT_FORECAST_KEY, openAssistantForecast);
    return () => window.removeEventListener(ASSISTANT_FORECAST_KEY, openAssistantForecast);
  }, [anchorReady, onCharts, user]);

  const range = rangeFor(unit, anchor, 1);
  const previousAnchor = shiftAnchor(unit, anchor, -1, 1);
  const previousRange = rangeFor(unit, previousAnchor, 1);
  const storedPaydayRule = accountPaydayRule(user?.id ?? "");
  const fetchEnd = onCharts ? "2099-12-31" : storedPaydayRule && storedPaydayRule.kind !== "calendar"
    ? shiftAnchor("month", range.end, 2)
    : range.end;

  useEffect(() => {
    if (!user) return;
    let active = true;
    loadHomeWidgets(user.id).then((layout) => {
      if (active) setWidgetLayout(layout);
    }).catch(() => {
      if (active) setWidgetLayout(storedHomeLayout());
    }).finally(() => {
      if (active) setWidgetsReady(true);
    });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!user) return;
      setMonthStart(await loadMonthStart(user.id));
      setCategoryView(await loadCategoryView(user.id));
      const historyStart = ["2000-01-01", salaryFetchStart(range, unit), salaryFetchStart(previousRange, unit)].sort()[0];
      const [categoryRows, rows, budgetRows, expenseRows, openingRows] = await Promise.all([
        getCategories(user.id),
        getTransactions(user.id, { start: historyStart, end: fetchEnd }),
        getCategoryBudgets(user.id, currency),
        getExpenses(user.id),
        getMonthOpenings(user.id),
      ]);
      if (!active) return;
      setCategories(categoryRows.map((category) => ({ id: category.id, name: category.name, nameEn: category.name_en ?? null, nameFr: category.name_fr ?? null, color: category.color, parentId: category.parent_id ?? null })));
      setBudgets(budgetRows);
      const variableCategoryIds = new Set(categoryRows.filter((category) => isVariableSpendCategory({ name: category.name, name_en: category.name_en })).map((category) => category.id));
      setCharges((expenseRows ?? [])
        .filter((expense) => (expense.currency || "EUR") === currency)
        .map((expense) => ({
          categoryId: expense.category_id,
          amountCents: Math.round(Number(expense.amount) * 100),
          type: expense.category_id && variableCategoryIds.has(expense.category_id) ? "variable" as const : (expense.expense_type ?? "fixed_recurring"),
          active: expense.active !== false,
          day: getDayOfMonth(expense.expense_date),
          onceMonth: expense.expense_type === "fixed_once" ? `${expense.expense_date.slice(0, 7)}-01` : null,
          label: expense.label,
          matchPattern: expense.match_pattern ?? null,
        })));
      setOpenings(Object.fromEntries(openingRows.map((row) => [row.month, row.amountCents])));
      const mapped = rows.map(toHistoryRow);
      setHistory(mapped);
      if (!onCharts && initialPaydayAnchor.current) {
        initialPaydayAnchor.current = false;
        const selected = localStorage.getItem(accountChoiceKey(user.id, "selected"));
        const rule = accountPaydayRule(user.id, selected);
        if (selected && rule && rule.kind !== "calendar") {
          const accountRows = mapped.filter((row) => row.accountId === selected);
          const salaryIds = incomeCategoryIds(categoryRows.map((row) => ({ id: row.id, name: row.name, parentId: row.parent_id })));
          const dates = paydayByFundedMonth(accountRows, salaryIds, rule);
          const current = transactionMonth(formatISODate(new Date()), dates, "salary", rule);
          setAnchor(`${current}-01`);
        }
      }
      setLoading(false);
      const [model, synced] = await Promise.all([
        categorizeWithModel(),
        ensureTransactionSync(user.id),
      ]);
      if (active && model.updated + synced > 0) {
        const fresh = await getTransactions(user.id, { start: historyStart, end: fetchEnd });
        if (active) setHistory(fresh.map(toHistoryRow));
      }
    };
    load();
    return () => { active = false; };
  }, [user, onCharts, range.start, fetchEnd, previousRange.start, previousRange.end, historyRevision]);

  const { selectedId, defaultId, selectAccount, ensureChoice } = useAccountChoice();
  const accounts = useMemo(() => rememberAccounts(user?.id ?? "", collectAccounts(history)), [history, user?.id]);
  const settled = useMemo(() => settleAccounts(accounts, selectedId, defaultId), [accounts, selectedId, defaultId]);
  useEffect(() => {
    ensureChoice(accounts);
  }, [accounts, ensureChoice]);
  const accountHistory = useMemo(
    () => settled.selectedId ? history.filter((row) => row.accountId === settled.selectedId) : history,
    [history, settled.selectedId],
  );
  const paydayRule = useMemo(() => accountPaydayRule(user?.id ?? "", settled.selectedId), [user?.id, settled.selectedId]);
  const monthStart = monthStartForRule(defaultMonthStart, paydayRule);
  const salaryCategoryIds = useMemo(
    () => incomeCategoryIds(categories),
    [categories]
  );
  const paydays = useMemo(
    () => paydayByFundedMonth(accountHistory, salaryCategoryIds, paydayRule),
    [accountHistory, salaryCategoryIds, paydayRule],
  );
  const monthKey = range.start.slice(0, 7);
  const previousMonthKey = previousRange.start.slice(0, 7);
  const transactions = accountHistory.filter((row) => transactionMonth(row.date, paydays, monthStart, paydayRule) === monthKey);
  const previous = accountHistory.filter((row) => transactionMonth(row.date, paydays, monthStart, paydayRule) === previousMonthKey);
  const totals = totalsFor(transactions, currency);
  const previousTotals = totalsFor(previous, currency);
  const flows = useMemo(
    () => monthFlowsFromTransactions(accountHistory, salaryCategoryIds, currency, monthStart, paydayRule),
    [accountHistory, salaryCategoryIds, monthStart, paydayRule],
  );
  const budgetParents = useMemo(
    () => bankParentIds(categories, transactions.map((transaction) => transaction.categoryId).filter((id): id is string => Boolean(id))),
    [categories, transactions],
  );
  const allowance = proratedAllowance(
    budgets
      .filter((budget) => budgetParents.has(budget.category_id))
      .map((budget) => ({
        month: budget.effective_month,
        amountCents: Number(budget.amount_cents),
        active: budget.active,
        forecast: budget.forecast,
      })),
    range,
  );
  const payday = paydays.get(monthKey) ?? configuredPeriodPayday(paydays, monthKey, paydayRule) ?? range.start;
  const periodStart = monthStart === "calendar" ? range.start : payday;
  const periodEnd = monthStart === "calendar"
    ? range.end
    : fundedPeriodEnd(paydays, payday, monthKey, paydayRule);
  const planned = fixedPlannedCents(charges, { start: periodStart, end: periodEnd });
  const plannedTotal = allowance.cents + planned.cents;
  const variableAllowances = useMemo(() => {
    const amounts = new Map<string, number>();
    for (const charge of charges) {
      if (!charge.active || charge.type !== "variable" || !charge.categoryId || charge.amountCents <= 0) continue;
      amounts.set(charge.categoryId, (amounts.get(charge.categoryId) ?? 0) + charge.amountCents);
    }
    return amounts;
  }, [charges]);
  const openingMap = useMemo(
    () => new Map(Object.entries(accounts.length > 1 && settled.selectedId !== settled.defaultId ? {} : openings)),
    [accounts.length, openings, settled.defaultId, settled.selectedId],
  );
  const beforePayday = openingBalanceCents(monthKey, flows, openingMap);
  const today = formatISODate(new Date());
  const { upcoming, paid } = fixedChargeStatus(
    charges,
    { start: periodStart, end: periodEnd },
    transactions.map((transaction) => ({ ...transaction, merchant: `${transaction.merchant} ${transaction.name}` })),
  );
  const upcomingTotal = upcoming.reduce((sum, charge) => sum + charge.amountCents, 0);
  // Already posted spending is in the salary left. Only charges that have not
  // hit the statement yet stay reserved, so a new expense lowers the forecast.
  const projectedLeft = salaryLeftCents(monthKey, flows, openingMap) - upcomingTotal;
  const balance = accountBalance({
    openingCents: beforePayday,
    incomeCents: totals.income,
    spentCents: totals.netSpend,
    upcomingCents: upcomingTotal,
  });
  const periodKind = today < periodStart ? "future" as const : today > periodEnd ? "past" as const : "current" as const;
  const alert = periodAlert({
    currentCents: balance.currentCents,
    spentCents: totals.netSpend,
    upcoming: upcoming.map((charge) => ({ due: charge.due, amountCents: charge.amountCents })),
    periodStart,
    periodEnd,
    today,
  });
  const change = percentChange(totals.netSpend, previousTotals.netSpend);
  const byCategory = spendByCategory(transactions, currency);
  const monthOf = useMemo(() => (date: string) => transactionMonth(date, paydays, monthStart, paydayRule), [paydays, monthStart, paydayRule]);
  const averageBreakdown = useMemo(
    () => averageCategoryId ? categoryAverageMonths(accountHistory, currency, monthKey, averageCategoryId, monthOf) : null,
    [averageCategoryId, accountHistory, monthKey, monthOf],
  );
  const categoryCounts = operationCountByCategory(transactions, currency);
  const slices = [...byCategory.entries()]
    .map(([categoryId, amount]) => ({
      category: categories.find((category) => category.id === categoryId) ?? { id: "none", name: "Uncategorized", color: "#A1A1A1" },
      amount,
      count: categoryCounts.get(categoryId) ?? 0,
    }))
    .filter((slice) => slice.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const latestOperations = [...transactions].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 10);
  const merchants = useMemo(() => {
    const map = new Map<string, { total: number; count: number; categoryId: string | null }>();
    for (const transaction of transactions) {
      if (transaction.currency !== currency || transaction.kind !== "expense" || transaction.amountCents >= 0) continue;
      const label = transaction.name || transaction.merchant;
      const current = map.get(label) ?? { total: 0, count: 0, categoryId: transaction.categoryId };
      current.total += -transaction.amountCents;
      current.count += 1;
      map.set(label, current);
    }
    return [...map.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 8);
  }, [transactions]);

  const months = Array.from({ length: 6 }, (_, index) => shiftAnchor("month", anchor, index - 5, 1));

  const variableProjection = useMemo(() => {
    const ids = new Set<string>();
    for (const category of categories) {
      if (isVariableSpendCategory(category)) ids.add(category.id);
    }
    for (const charge of charges) {
      if (charge.active && charge.type === "variable" && charge.categoryId) ids.add(charge.categoryId);
    }
    const spentByPeriod = new Map<string, Record<string, number>>();
    for (const row of accountHistory) {
      if (row.currency !== currency || row.kind !== "expense" || row.amountCents >= 0 || !row.categoryId || !ids.has(row.categoryId)) continue;
      const key = monthOf(row.date);
      const bucket = spentByPeriod.get(key) ?? {};
      bucket[row.categoryId] = (bucket[row.categoryId] ?? 0) + -row.amountCents;
      spentByPeriod.set(key, bucket);
    }
    return variableForecast({
      periods: [...spentByPeriod.entries()].map(([key, spent]) => ({ key, spent })),
      currentKey: monthKey,
      categoryIds: [...ids],
    });
  }, [categories, charges, accountHistory, currency, monthOf, monthKey]);
  const variableCents = periodKind === "current" ? variableProjection.remainingCents : 0;
  const variableTrend = forecastOpen && periodKind === "current" && variableProjection.rows.length > 0
    ? variableSpendingTrend({
        transactions: accountHistory,
        categoryIds: new Set(variableProjection.rows.map((row) => row.id)),
        currency,
        period: monthKey,
        periodStart,
        today,
        monthStart,
        paydays,
        paydayRule,
      })
    : undefined;
  const variableRows = periodKind === "current"
    ? variableProjection.rows
      .filter((row) => row.remainingCents > 0)
      .map((row) => {
        const category = categories.find((item) => item.id === row.id);
        return {
          label: category ? (locale === "fr" ? category.name : categoryDisplayName(category)) : row.id,
          usualCents: row.typicalCents,
          spentCents: row.spentCents,
          remainingCents: row.remainingCents,
        };
      })
      .sort((left, right) => right.remainingCents - left.remainingCents)
    : [];
  const upcomingRows = (() => {
    if (upcoming.length === 0) return [] as { label: string; hint: string; amountCents: number }[];
    const rootOf = (categoryId: string | null) => {
      let current = categories.find((item) => item.id === categoryId) ?? null;
      while (current?.parentId) {
        const parent = categories.find((item) => item.id === current?.parentId);
        if (!parent) break;
        current = parent;
      }
      return current;
    };
    const groups = new Map<string, { label: string; amountCents: number; count: number }>();
    for (const charge of upcoming) {
      const root = rootOf(charge.categoryId);
      const key = root?.id ?? "other";
      const label = root
        ? (locale === "fr" ? root.name : categoryDisplayName(root))
        : t("otherCategories");
      const current = groups.get(key) ?? { label, amountCents: 0, count: 0 };
      current.amountCents += charge.amountCents;
      current.count += 1;
      groups.set(key, current);
    }
    return [...groups.values()]
      .sort((left, right) => right.amountCents - left.amountCents)
      .map((group) => ({
        label: group.label,
        hint: t("upcomingGroupCount", { count: group.count }),
        amountCents: group.amountCents,
      }));
  })();
  const forecastBalance = {
    ...balance,
    forecastCents: balance.forecastCents - variableCents,
  };
  const forecastPath = periodKind === "current" && today <= periodEnd
    ? paydayTrough({
        currentCents: balance.currentCents,
        today,
        payday: shiftDate(periodEnd, 1),
        charges: upcoming.map((charge) => ({ label: charge.label, amountCents: charge.amountCents, due: charge.due })),
      })
    : null;
  if (forecastPath) spreadRemainder(forecastPath.days, variableCents);
  useEffect(() => {
    setSpendFilter(null);
    setForecastOpen(false);
  }, [monthKey]);
  useEffect(() => {
    if (assistantForecastMonth !== monthKey || periodKind !== "current") return;
    const frame = requestAnimationFrame(() => {
      setForecastOpen(true);
      setAssistantForecastMonth(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [assistantForecastMonth, monthKey, periodKind]);
  useEffect(() => {
    if (!widgetOrder.includes("categoryDonut")) setSpendFilter(null);
  }, [widgetOrder]);
  useLayoutEffect(() => {
    if (onCharts || !balanceCollapsed) return;
    const bar = balanceStickyRef.current;
    const main = mainRef.current;
    if (!bar || !main) return;
    let lastHeight = bar.getBoundingClientRect().height;
    let frame = 0;
    let stable = 0;
    const follow = () => {
      const height = bar.getBoundingClientRect().height;
      const delta = lastHeight - height;
      lastHeight = height;
      if (delta > 0.5 && main.scrollTop > 0) {
        balancingScroll.current = true;
        main.scrollTop = Math.max(0, main.scrollTop - delta);
        if (main.scrollTop <= 0) keepCollapsed.current = true;
        balancingScroll.current = false;
      }
      stable = Math.abs(delta) < 0.5 ? stable + 1 : 0;
      if (stable < 4) frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [balanceCollapsed, onCharts]);

  if (authLoading || loading) {
    return <LoadingScreen />;
  }
  if (!user) return null;

  const days = Math.max(inclusiveDays(periodStart, periodEnd < today ? periodEnd : today), 1);
  const averageCategory = categories.find((category) => category.id === averageCategoryId);

  const money = (cents: number) => formatMoney(cents, locale);
  const ledgerMonthKeys = Array.from({ length: 7 }, (_, index) => shiftAnchor("month", anchor, index - 6, 1).slice(0, 7));
  const ledger = monthLedger({ months: ledgerMonthKeys, transactions: accountHistory, currency, monthOf });
  const monthName = (key: string) => formatShortMonth(key, locale).replace(/\.$/, "");
  const chartMax = Math.max(...months.map((item) => totalsFor(accountHistory.filter((row) => transactionMonth(row.date, paydays, monthStart, paydayRule) === item.slice(0, 7)), currency).netSpend), 1);
  const unfinished = today >= periodStart && today < periodEnd;
  const savingsMonthKeys = Array.from({ length: 7 }, (_, index) => shiftAnchor("month", anchor, index - 6, 1).slice(0, 7));
  const savings = savingsByMonth(accountHistory, currency, savingsMonthKeys, (date) => transactionMonth(date, paydays, monthStart, paydayRule), unfinished ? monthKey : null);
  const openBalance = (key = monthKey, cents = beforePayday) => {
    const decimal = locale === "fr" ? "," : ".";
    setBalanceMonth(key);
    setBalanceBaseline(cents);
    setBalanceDraft(`${cents < 0 ? "-" : ""}${(Math.abs(cents) / 100).toFixed(2).replace(".", decimal)}`);
    setBalanceOpen(true);
  };
  const card = "rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]";
  const cardTitle = "text-[17px] font-semibold leading-snug tracking-tight text-gray-900 dark:text-white";

  function periodBounds(key: string) {
    const periodRange = rangeFor("month", `${key}-01`, 1);
    const paydayDate = paydays.get(key) ?? configuredPeriodPayday(paydays, key, paydayRule) ?? periodRange.start;
    return {
      start: monthStart === "calendar" ? periodRange.start : paydayDate,
      end: monthStart === "calendar"
        ? periodRange.end
        : fundedPeriodEnd(paydays, paydayDate, key, paydayRule),
    };
  }

  function buildRange(startKey: string, endKey: string) {
    const keys = monthKeysBetween(startKey, endKey);
    const first = keys[0];
    const last = keys[keys.length - 1];
    const window = { start: periodBounds(first).start, end: periodBounds(last).end };
    const periodTransactions = accountHistory.filter((row) => keys.includes(monthOf(row.date)));
    const periodTotals = totalsFor(periodTransactions, currency);
    const previousKeys = monthKeysBetween(
      shiftAnchor("month", `${first}-01`, -(keys.length), 1).slice(0, 7),
      shiftAnchor("month", `${first}-01`, -1, 1).slice(0, 7),
    );
    const periodPreviousTotals = totalsFor(accountHistory.filter((row) => previousKeys.includes(monthOf(row.date))), currency);
    const kind = today < window.start ? "future" as const : today > window.end ? "past" as const : "current" as const;
    const periodCounts = operationCountByCategory(periodTransactions, currency);
    const periodSlices = [...spendByCategory(periodTransactions, currency).entries()]
      .map(([categoryId, amount]) => ({
        category: categories.find((category) => category.id === categoryId) ?? { id: "none", name: "Uncategorized", color: "#A1A1A1" },
        amount,
        count: periodCounts.get(categoryId) ?? 0,
      }))
      .filter((slice) => slice.amount > 0)
      .sort((left, right) => right.amount - left.amount);
    const { upcoming: periodUpcoming, paid: periodPaid } = fixedChargeStatus(
      charges,
      window,
      periodTransactions.map((transaction) => ({ ...transaction, merchant: `${transaction.merchant} ${transaction.name}` })),
    );
    const periodUpcomingTotal = periodUpcoming.reduce((sum, charge) => sum + charge.amountCents, 0);
    const opening = openingBalanceCents(first, flows, openingMap);
    const periodBalance = accountBalance({
      openingCents: opening,
      incomeCents: periodTotals.income,
      spentCents: periodTotals.netSpend,
      upcomingCents: periodUpcomingTotal,
    });
    const parents = bankParentIds(categories, periodTransactions.map((transaction) => transaction.categoryId).filter((id): id is string => Boolean(id)));
    const allowanceRange = { start: rangeFor("month", `${first}-01`, 1).start, end: rangeFor("month", `${last}-01`, 1).end };
    const periodAllowance = proratedAllowance(
      budgets
        .filter((budget) => parents.has(budget.category_id))
        .map((budget) => ({
          month: budget.effective_month,
          amountCents: Number(budget.amount_cents),
          active: budget.active,
          forecast: budget.forecast,
        })),
      allowanceRange,
    );
    const periodPlanned = fixedPlannedCents(charges, window);
    const focusKey = keys.includes(monthKey) ? monthKey : last;
    const focus = periodBounds(focusKey);
    const variableIds = new Set<string>();
    for (const category of categories) {
      if (isVariableSpendCategory(category)) variableIds.add(category.id);
    }
    for (const charge of charges) {
      if (charge.active && charge.type === "variable" && charge.categoryId) variableIds.add(charge.categoryId);
    }
    const spentByPeriod = new Map<string, Record<string, number>>();
    for (const row of accountHistory) {
      if (row.currency !== currency || row.kind !== "expense" || row.amountCents >= 0 || !row.categoryId || !variableIds.has(row.categoryId)) continue;
      const period = monthOf(row.date);
      const bucket = spentByPeriod.get(period) ?? {};
      bucket[row.categoryId] = (bucket[row.categoryId] ?? 0) + -row.amountCents;
      spentByPeriod.set(period, bucket);
    }
    const variable = variableForecast({
      periods: [...spentByPeriod.entries()].map(([periodKey, spent]) => ({ key: periodKey, spent })),
      currentKey: focusKey,
      categoryIds: [...variableIds],
    });
    const reserveVariable = kind === "current" && keys.includes(monthKey);
    const periodForecast = {
      ...periodBalance,
      forecastCents: periodBalance.forecastCents - (reserveVariable ? variable.remainingCents : 0),
    };
    const periodAlertResult = keys.includes(monthKey) ? periodAlert({
      currentCents: balance.currentCents,
      spentCents: totals.netSpend,
      upcoming: upcoming.map((charge) => ({ due: charge.due, amountCents: charge.amountCents })),
      periodStart,
      periodEnd,
      today,
    }) : null;
    const periodLedger = monthLedger({ months: keys, transactions: accountHistory, currency, monthOf });
    const periodUnfinished = today >= focus.start && today < focus.end && keys.includes(monthKey);
    const periodSavings = savingsByMonth(accountHistory, currency, keys, monthOf, periodUnfinished ? monthKey : null);
    const merchantMap = new Map<string, { total: number; count: number; categoryId: string | null }>();
    for (const transaction of periodTransactions) {
      if (transaction.currency !== currency || transaction.kind !== "expense" || transaction.amountCents >= 0) continue;
      const label = transaction.name || transaction.merchant;
      const current = merchantMap.get(label) ?? { total: 0, count: 0, categoryId: transaction.categoryId };
      current.total += -transaction.amountCents;
      current.count += 1;
      merchantMap.set(label, current);
    }
    const monthAnchors = keys.map((key) => `${key}-01`);
    const periodChartMax = Math.max(...keys.map((key) => totalsFor(accountHistory.filter((row) => monthOf(row.date) === key), currency).netSpend), 1);
    const rangeTitle = (key: string) => {
      const label = formatMonthLabel(key, locale);
      return label.charAt(0).toLocaleUpperCase(locale === "fr" ? "fr" : "en") + label.slice(1);
    };
    const shortMonth = (key: string) => formatShortMonth(key, locale).replace(/\.$/, "");
    return {
      key: last,
      rangeLabel: keys.length === 1
        ? (last === monthKey && kind === "current" ? t("currentMonth") : rangeTitle(last))
        : `${shortMonth(first)} – ${shortMonth(last)}`,
      transactions: periodTransactions,
      totals: periodTotals,
      previousTotals: periodPreviousTotals,
      slices: periodSlices,
      upcoming: periodUpcoming,
      paid: periodPaid,
      upcomingTotal: periodUpcomingTotal,
      periodStart: window.start,
      periodEnd: window.end,
      periodKind: kind,
      beforePayday: opening,
      forecastBalance: periodForecast,
      alert: periodAlertResult,
      variableRemaining: reserveVariable ? variable.remainingCents : 0,
      projectedLeft: salaryLeftCents(focusKey, flows, openingMap) - (reserveVariable ? periodUpcomingTotal : 0),
      plannedTotal: periodAllowance.cents + periodPlanned.cents,
      ledger: periodLedger,
      monthAnchors,
      chartMax: periodChartMax,
      savings: periodSavings,
      merchants: [...merchantMap.entries()].sort((left, right) => right[1].total - left[1].total),
      latestOperations: [...periodTransactions].sort((left, right) => right.date.localeCompare(left.date) || right.id.localeCompare(left.id)).slice(0, 10),
      days: Math.max(inclusiveDays(window.start, window.end < today ? window.end : today), 1),
      change: percentChange(periodTotals.netSpend, periodPreviousTotals.netSpend),
      unfinished: periodUnfinished,
    };
  }

  const chartStart = chartRange?.start ?? shiftAnchor("month", `${monthKey}-01`, -6, 1).slice(0, 7);
  const chartEnd = chartRange?.end ?? monthKey;
  const chartView = onCharts ? buildRange(chartStart, chartEnd) : null;
  const forecastDays = forecastPath?.days.map((day) => ({
    ...day,
    label: formatDayMonth(day.date, locale),
  })) ?? [];
  const forecastOperations: ForecastOperation[] = forecastPath?.charges.map((charge, index) => {
    const match = upcoming.find((item) => item.label === charge.label && item.due === charge.due && item.amountCents === charge.amountCents);
    const category = categories.find((item) => item.id === match?.categoryId);
    return {
      id: `charge-${index}`,
      date: charge.due < today ? today : charge.due,
      label: charge.label,
      dueLabel: formatDayMonth(charge.due, locale),
      amountCents: charge.amountCents,
      kind: "expense",
      iconName: category ? `${category.name} ${categoryDisplayName(category)}` : charge.label,
      color: category?.color ?? "#6D4AFF",
    };
  }) ?? [];
  const low = forecastStats(clipForecastDays(forecastDays, today, "period", periodEnd));
  const lowDate = low.lowDate;
  const shortfall = lowDate && low.lowCents < 0 ? {
    amount: money(low.lowCents),
    date: t("forecastLowOn", { date: formatDayMonth(lowDate, locale) }),
    chargesTitle: t("chargesBeforeLow"),
    charges: forecastOperations.filter((charge) => charge.date <= lowDate).slice(0, 2).map((charge) => ({
      id: charge.id,
      label: charge.label,
      amount: money(-charge.amountCents),
    })),
    action: t("openForecast"),
    onOpen: () => setForecastOpen(true),
  } : undefined;
  const setWidgetVisible = async (id: HomeWidget, visible: boolean) => {
    const hidden = visible ? widgetLayout.hidden.filter((item) => item !== id) : [...widgetLayout.hidden, id];
    const next = { ...widgetLayout, hidden };
    setWidgetLayout(next);
    setSavingWidgets(true);
    try {
      await saveHomeWidgets(user.id, next);
    } catch {
      showError(t("widgetVisibilitySaveError"));
    } finally {
      setSavingWidgets(false);
    }
  };

  const saveTransactionCategory = async (categoryId: string, keyword: string | null) => {
    if (!editingTransaction || savingTransactionCategory) return;
    setSavingTransactionCategory(true);
    try {
      await updateTransactionCategory(user.id, editingTransaction.id, categoryId, keyword);
      setEditingTransaction(null);
    } catch {
      showError(t("transactionCategorySaveError"));
    } finally {
      setHistoryRevision((revision) => revision + 1);
      setSavingTransactionCategory(false);
    }
  };

  return (
    <div className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-[#F5F7FA] px-4 dark:bg-[#0B0C10] lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none">
      <Header
        month={onCharts ? undefined : `${formatMonthName(monthKey, locale)} ${monthKey.slice(0, 4)}`}
        isCurrentMonth={periodKind === "current"}
        onCurrentMonth={async () => {
          let currentMonth = monthOf(today);
          if (monthStart === "salary" && fetchEnd < today) {
            try {
              const rows = await getTransactions(user.id, { start: today.slice(0, 7) + "-01", end: today });
              const currentRows = rows.map(toHistoryRow).filter((row) => !settled.selectedId || row.accountId === settled.selectedId);
              currentMonth = transactionMonth(today, paydayByFundedMonth(currentRows, salaryCategoryIds, paydayRule), monthStart, paydayRule);
            } catch {
              // The loaded history still provides a navigation target if the read fails.
            }
          }
          setAnchor((current) => current === anchor ? `${currentMonth}-01` : current);
        }}
      />
      {!onCharts && forecastPath && (
        <ForecastPopup
          open={forecastOpen}
          onClose={() => setForecastOpen(false)}
          periodEnd={periodEnd}
          estimatedPayday={monthStart === "salary" && paydayRule && !paydays.has(shiftAnchor("month", `${monthKey}-01`, 1).slice(0, 7)) ? shiftDate(periodEnd, 1) : undefined}
          today={today}
          currentCents={forecastBalance.currentCents}
          days={forecastDays}
          operations={forecastOperations}
          variableCents={variableCents}
          variableTrend={variableTrend}
          money={money}
          locale={locale}
          t={t}
        />
      )}
      <main
        ref={mainRef}
        onScroll={(event) => {
          if (onCharts || balancingScroll.current) return;
          const y = event.currentTarget.scrollTop;
          if (y > 0) keepCollapsed.current = false;
          if (keepCollapsed.current) return;
          const next = balanceFolded.current ? y > 0 : y > 96;
          if (next === balanceFolded.current) return;
          balanceFolded.current = next;
          setBalanceCollapsed(next);
        }}
        className="flex min-h-0 flex-1 touch-pan-y flex-col gap-4 overflow-x-hidden overflow-y-auto pt-[var(--availo-header)] pb-[calc(6.25rem+env(safe-area-inset-bottom))] [overflow-anchor:none] lg:grid lg:grid-cols-2 lg:pb-[max(1rem,env(safe-area-inset-bottom))] lg:content-start"
        onPointerDown={(event) => {
          if (onCharts || balanceOpen || averageCategoryId || event.pointerType !== "touch") return;
          swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
        }}
        onPointerMove={(event) => {
          const start = swipe.current;
          if (!start || event.pointerId !== start.id) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) swipe.current = null;
        }}
        onPointerUp={(event) => {
          const start = swipe.current;
          swipe.current = null;
          if (onCharts || !start || event.pointerId !== start.id || balanceOpen || averageCategoryId) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) || Date.now() < swipeLock.current) return;
          swipeLock.current = Date.now() + 450;
          setAnchor((current) => shiftAnchor(unit, current, dx < 0 ? 1 : -1, 1));
        }}
        onPointerCancel={() => {
          swipe.current = null;
        }}
        onWheel={(event) => {
          if (!onCharts && balanceFolded.current && event.currentTarget.scrollTop <= 0 && event.deltaY < 0) {
            keepCollapsed.current = false;
            balanceFolded.current = false;
            setBalanceCollapsed(false);
          }
          if (onCharts || balanceOpen || averageCategoryId || Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
            wheelX.current = 0;
            return;
          }
          // A trackpad swipe keeps sending events after the first step. Hold the
          // lock until that gesture goes quiet so it moves only one month.
          if (Date.now() < swipeLock.current) {
            wheelX.current = 0;
            swipeLock.current = Date.now() + 500;
            return;
          }
          wheelX.current += event.deltaX;
          if (Math.abs(wheelX.current) < 70) return;
          const direction = wheelX.current > 0 ? 1 : -1;
          wheelX.current = 0;
          swipeLock.current = Date.now() + 500;
          setAnchor((current) => shiftAnchor(unit, current, direction, 1));
        }}
      >
        {!onCharts && (
          <details className="relative -order-2 px-1 lg:col-span-2 [&:not([open])]:-mb-7">
            <summary
              title={t("chooseWidgets")}
              className="ml-auto flex size-11 cursor-pointer list-none items-center justify-center rounded-full text-gray-500 hover:bg-gray-200/50 hover:text-gray-900 dark:text-[#9299AC] dark:hover:bg-white/5 dark:hover:text-white [&::-webkit-details-marker]:hidden"
            >
              <AdjustmentsHorizontalIcon aria-hidden="true" className="size-[18px]" />
              <span className="sr-only">{t("chooseWidgets")}</span>
            </summary>
            <fieldset disabled={!widgetsReady || savingWidgets} className="mt-1 grid min-w-0 gap-x-5 rounded-2xl border border-gray-200 bg-white px-3 py-1 dark:border-white/10 dark:bg-[#17191F] sm:grid-cols-2">
              <legend className="sr-only">{t("homeWidgets")}</legend>
              {widgetLayout.order.map((id) => (
                <label key={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm text-gray-900 dark:text-white">
                  <span>{t(HOME_WIDGET_LABEL[id])}</span>
                  <input
                    type="checkbox"
                    checked={!widgetLayout.hidden.includes(id)}
                    onChange={(event) => void setWidgetVisible(id, event.currentTarget.checked)}
                    className="size-4 shrink-0 accent-flow-primary"
                  />
                </label>
              ))}
            </fieldset>
          </details>
        )}
        {widgetOrder.includes("balance") && !onCharts && (
          <div className="contents">
            <AccountBalanceCard
              balance={forecastBalance}
              periodKind={periodKind}
              forecastLabel={t("projectedOn", { date: formatNumericDayMonth(periodEnd, locale) })}
              money={money}
              onEditOpening={() => openBalance(monthKey, beforePayday)}
              variableCents={variableCents}
              variableRows={variableRows}
              upcomingRows={upcomingRows}
              paidCharges={paid}
              collapsed={balanceCollapsed}
              pinned
              barRef={balanceStickyRef}
              accounts={accounts.length > 1 ? { items: accounts, selectedId: settled.selectedId, defaultId: settled.defaultId, onSelect: selectAccount } : null}
              onOpenForecast={forecastPath ? () => setForecastOpen(true) : undefined}
              t={t}
            />
          </div>
        )}
        {onCharts && chartView && (
          <div className="lg:col-span-2" style={{ order: -1 }}>
            <ChartRange
              start={chartStart}
              end={chartEnd}
              year={chartYear ?? Number(chartEnd.slice(0, 4))}
              onYear={setChartYear}
              onRange={(start, end) => {
                setChartRange({ start, end });
                setChartYear(Number(end.slice(0, 4)));
              }}
              onReset={() => {
                setChartRange(null);
                setChartYear(null);
              }}
            />
          </div>
        )}
        {onCharts && widgetOrder.includes("balance") && (() => {
          const view = onCharts ? chartView : null;
          const cardKind = view?.periodKind ?? periodKind;
          const cardRemaining = view?.variableRemaining ?? variableProjection.remainingCents;
          const cardKey = view?.key ?? monthKey;
          return (
            <div className={wideWidgets.includes("balance") ? "lg:col-span-2" : ""} style={{ order: widgetOrder.indexOf("balance") }}>
              <AccountBalanceCard
                balance={view?.forecastBalance ?? forecastBalance}
                periodKind={cardKind}
                forecastLabel={t("projectedOn", { date: formatLongDayMonth(view?.periodEnd ?? periodEnd, locale) })}
                money={money}
                onEditOpening={() => openBalance(cardKey, view?.beforePayday ?? beforePayday)}
                variableCents={cardKind === "current" ? cardRemaining : 0}
                variableRows={cardKind === "current" ? variableRows : []}
                upcomingRows={cardKind === "current" ? upcomingRows : []}
                paidCharges={view?.paid ?? paid}
                accounts={accounts.length > 1 ? { items: accounts, selectedId: settled.selectedId, defaultId: settled.defaultId, onSelect: selectAccount } : null}
                t={t}
              />
            </div>
          );
        })()}
        {widgetOrder.includes("shortfall") && (() => {
          const view = onCharts ? chartView : null;
          const cardAlert = view ? view.alert : alert;
          if (!cardAlert) return null;
          return (
            <div className={wideWidgets.includes("shortfall") ? "lg:col-span-2" : ""} style={{ order: widgetOrder.indexOf("shortfall") }}>
              <PeriodAlertCard
                title={t("periodAlert")}
                alert={cardAlert.kind !== "safe"}
                shortfall={onCharts ? undefined : shortfall}
                message={t(cardAlert.kind === "already" ? "alertAlready" : cardAlert.kind === "charges" ? "alertCharges" : cardAlert.kind === "pace" ? "alertPace" : "alertSafe", { date: formatDayMonth(cardAlert.date, locale) })}
              />
            </div>
          );
        })()}
        {widgetOrder.includes("categoryDonut") && (() => {
          const view = onCharts ? chartView : null;
          const cardSlices = view?.slices ?? slices;
          const cardKind = view?.periodKind ?? periodKind;
          const cardKey = view?.key ?? monthKey;
          const donut = categoryDonut(cardSlices.map((slice) => ({ id: slice.category.id, amountCents: slice.amount, count: slice.count })));
          return (
            <div className={wideWidgets.includes("categoryDonut") ? "lg:col-span-2" : ""} style={{ order: widgetOrder.indexOf("categoryDonut") }}>
              <CategoryDonutCard
                title={t("spendingByCategory")}
                periodLabel={view && view.monthAnchors.length > 1 ? view.rangeLabel : formatMonthName(cardKey, locale)}
                totalLabel={cardKind === "current" ? t("toDate") : t("spentLabel")}
                emptyLabel={t("noSpendingPeriod")}
                totalCents={donut.totalCents}
                slices={donut.slices.map((slice) => {
                  const source = cardSlices.find((item) => item.category.id === slice.id);
                  return {
                    ...slice,
                    name: slice.id === "others" ? t("otherCategories") : (locale === "fr" ? source?.category.name : categoryDisplayName(source?.category ?? { name: "" })) || t("uncategorized"),
                    color: slice.id === "others" ? "#929AAF" : source?.category.color ?? "#929AAF",
                  };
                })}
                selected={spendFilter}
                onSelect={(id) => {
                  setSpendFilter((current) => current === id ? null : id);
                  setOpsTab("posted");
                }}
                money={money}
                href={`/transactions?month=${cardKey}`}
                selectedOperations={!onCharts && spendFilter ? {
                  href: synthesisCategoryHref(cardKey, spendFilter, donut.otherIds),
                  label: (name) => t("viewCategoryOperations", { category: name }),
                } : undefined}
                shareLabel={(percent, count) => t("categoryShare", { percent, operations: count === 1 ? t("oneTransaction") : t("transactionCount", { count }) })}
              />
            </div>
          );
        })()}
        {widgetOrder.includes("operations") && (() => {
          const view = onCharts ? chartView : null;
          const cardTransactions = view?.transactions ?? transactions;
          const cardSlices = view?.slices ?? slices;
          const cardUpcoming = view?.upcoming ?? upcoming;
          const cardKey = view?.key ?? monthKey;
          const donut = categoryDonut(cardSlices.map((slice) => ({ id: slice.category.id, amountCents: slice.amount, count: slice.count })));
          return (
            <div className={wideWidgets.includes("operations") ? "lg:col-span-2" : ""} style={{ order: widgetOrder.indexOf("operations") }}>
              <OperationsCard
                title={t("operationsTitle")}
                seeAll={t("seeAll")}
                postedLabel={t("postedTab")}
                upcomingLabel={t("upcoming")}
                emptyPosted={t("noTransactions")}
                emptyUpcoming={t("noUpcomingPeriod")}
                clearFilterLabel={t("clearFilter")}
                filterLabel={spendFilter == null ? null : spendFilter === "others" ? t("otherCategories") : (locale === "fr" ? cardSlices.find((slice) => slice.category.id === spendFilter)?.category.name : categoryDisplayName(cardSlices.find((slice) => slice.category.id === spendFilter)?.category ?? { name: "" })) || t("uncategorized")}
                tab={opsTab}
                onTab={(next) => {
                  setOpsTab(next);
                  if (next === "upcoming") setSpendFilter(null);
                }}
                posted={cardTransactions
                  .filter((transaction) => {
                    if (!spendFilter) return true;
                    if (transaction.kind !== "expense") return false;
                    if (!onCharts && transaction.currency !== currency) return false;
                    const id = transaction.categoryId ?? "none";
                    if (spendFilter === "others") return donut.otherIds.includes(id);
                    return id === spendFilter;
                  })
                  .sort((left, right) => right.date.localeCompare(left.date) || right.id.localeCompare(left.id))
                  .slice(0, 10)
                  .map((transaction) => {
                    const category = categories.find((item) => item.id === transaction.categoryId);
                    return {
                      id: transaction.id,
                      name: transaction.name || transaction.merchant,
                      dateLabel: formatDayMonth(transaction.date, locale),
                      amountCents: transaction.amountCents,
                      iconName: category ? `${category.name} ${categoryDisplayName(category)}` : "Other",
                      color: category?.color ?? "#6B7280",
                    };
                  })}
                upcoming={cardUpcoming.slice(0, 10).map((charge) => ({
                  ...charge,
                  due: formatDayMonth(charge.due, locale),
                  iconName: charge.label,
                  color: "#6D4AFF",
                }))}
                postedHref={!onCharts && spendFilter ? synthesisCategoryHref(cardKey, spendFilter, donut.otherIds) : `/transactions?month=${cardKey}${spendFilter && spendFilter !== "others" ? `&category=${spendFilter}` : ""}${spendFilter === "others" ? `&categories=${donut.otherIds.join(",")}` : ""}`}
                upcomingHref={`/transactions?month=${cardKey}&tab=upcoming`}
                money={money}
                onClearFilter={() => setSpendFilter(null)}
                onEditPosted={onCharts ? undefined : (id) => {
                  const transaction = cardTransactions.find((row) => row.id === id);
                  if (transaction) setEditingTransaction(transaction);
                }}
              />
            </div>
          );
        })()}
        {widgetOrder.includes("months") && (() => {
          const view = onCharts ? chartView : null;
          const cardLedger = view ? view.ledger : ledger;
          if (!cardLedger) return null;
          return (
            <div className={wideWidgets.includes("months") ? "lg:col-span-2" : ""} style={{ order: widgetOrder.indexOf("months") }}>
              <MonthLedgerCard
                title={t("monthLedger")}
                columns={[t("monthColumn"), t("income"), t("spent"), t("net")]}
                rows={cardLedger.rows.map((row) => ({ ...row, month: monthName(row.month) }))}
                total={{ netCents: cardLedger.netCents, label: t("total") }}
                highlights={[
                  { label: t("bestMonth"), value: t("inMonth", { amount: money(cardLedger.best.netCents), month: monthName(cardLedger.best.month) }), tone: cardLedger.best.netCents < 0 ? "negative" : "positive" },
                  { label: t("worstMonth"), value: t("inMonth", { amount: money(cardLedger.worst.netCents), month: monthName(cardLedger.worst.month) }), tone: cardLedger.worst.netCents < 0 ? "negative" : "positive" },
                  { label: t("onAverage"), value: t("perMonth", { amount: money(cardLedger.averageCents) }), tone: cardLedger.averageCents < 0 ? "negative" : "positive" },
                  ...(cardLedger.change ? [{ label: t("biggestChange"), value: t("monthChange", { amount: money(cardLedger.change.cents), from: monthName(cardLedger.change.from), to: monthName(cardLedger.change.to) }), tone: cardLedger.change.cents < 0 ? "negative" as const : "positive" as const }] : []),
                ]}
                money={money}
              />
            </div>
          );
        })()}
        {widgetOrder.includes("forecast") && (() => {
          const view = onCharts ? chartView : null;
          const left = view?.projectedLeft ?? projectedLeft;
          const income = view?.totals.income ?? totals.income;
          const opening = view?.beforePayday ?? beforePayday;
          const spent = view?.totals.netSpend ?? totals.netSpend;
          const reserved = view?.upcomingTotal ?? upcomingTotal;
          const cardKey = view?.key ?? monthKey;
          return (
            <section className={`${card} ${wideWidgets.includes("forecast") ? "lg:col-span-2" : ""}`} style={{ order: widgetOrder.indexOf("forecast") }}>
              <p className={cardTitle}>{t("forecastLeft")}</p>
              <p className={`mt-2 text-[34px] font-bold leading-none tracking-tight ${left < 0 ? "text-red-400" : "text-[#34D399]"}`}>
                <Odometer key={`${cardKey}-forecast`} value={money(left)} />
              </p>
              <div className="mt-4 space-y-2 border-t border-gray-200 pt-3 text-sm dark:border-white/10 lg:hidden">
                <button type="button" onClick={() => openBalance(cardKey, opening)} aria-label={t("editBalance")} className="flex w-full items-center justify-between gap-3 text-left">
                  <span className="text-gray-500">{t("income")}</span>
                  <span className="tabular-nums text-gray-900 dark:text-white">{money(income)}</span>
                </button>
                {opening !== 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-gray-500">{t("paydayBalance")}</span>
                    <span className="tabular-nums text-gray-900 dark:text-white">{money(opening)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-500">{t("spent")}</span>
                  <span className="tabular-nums text-gray-900 dark:text-white">{money(spent)}</span>
                </div>
                {reserved > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-gray-500">{t("upcoming")}</span>
                    <span className="tabular-nums text-gray-900 dark:text-white">{money(reserved)}</span>
                  </div>
                )}
              </div>
              <div className="mt-4 hidden gap-3 border-t border-gray-200 pt-3 text-sm dark:border-white/10 lg:grid lg:grid-cols-4">
                {([
                  [t("income"), money(income), true],
                  [t("paydayBalance"), money(opening), false],
                  [t("spent"), money(spent), false],
                  [t("upcoming"), money(reserved), false],
                ] as const).map(([label, value, editable]) => editable ? (
                  <button key={label} type="button" onClick={() => openBalance(cardKey, opening)} aria-label={t("editBalance")} className="rounded-2xl bg-gray-100 px-3 py-3 text-left dark:bg-[#23262F]">
                    <span className="block text-xs text-gray-500">{label}</span>
                    <span className="mt-1 block text-base font-semibold tabular-nums text-gray-900 dark:text-white">{value}</span>
                  </button>
                ) : (
                  <div key={label} className="rounded-2xl bg-gray-100 px-3 py-3 dark:bg-[#23262F]">
                    <span className="block text-xs text-gray-500">{label}</span>
                    <span className="mt-1 block text-base font-semibold tabular-nums text-gray-900 dark:text-white">{value}</span>
                  </div>
                ))}
              </div>
            </section>
          );
        })()}

        {widgetOrder.includes("spending") && (() => {
          const view = onCharts ? chartView : null;
          const spent = view?.totals.netSpend ?? totals.netSpend;
          const planned = view?.plannedTotal ?? plannedTotal;
          const percent = planned > 0 ? Math.round((spent / planned) * 100) : null;
          return (
            <section className={`${card} ${wideWidgets.includes("spending") ? "lg:col-span-2" : ""}`} style={{ order: widgetOrder.indexOf("spending") }}>
              <p className={cardTitle}>{t("monthSpending")}</p>
              <p className="mt-2 text-[34px] font-bold leading-none tracking-tight text-gray-900 dark:text-white">
                <Odometer key={`${view?.key ?? monthKey}-spent`} value={money(spent)} />
              </p>
              {percent != null && (
                <>
                  <p className="mt-1 text-sm text-gray-500">{t("ofPlanned", { amount: money(planned) })}</p>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                    <div className="h-full rounded-full bg-[#34D399]" style={{ width: `${Math.min(percent, 100)}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-gray-500">{t("ofBudget", { percent })}</p>
                </>
              )}
            </section>
          );
        })()}

        {widgetOrder.includes("categories") && (() => {
          const view = onCharts ? chartView : null;
          const cardSlices = view?.slices ?? slices;
          const cardTotals = view?.totals ?? totals;
          const cardKey = view?.key ?? monthKey;
          const cardStart = view?.periodStart ?? periodStart;
          const cardTop = categoriesOpen ? cardSlices : cardSlices.slice(0, categoryView === "rings" ? 3 : 5);
          const cardRows = categoriesOpen ? cardSlices : cardSlices.slice(0, 8);
          const allowanceHint = (categoryId: string, spent: number) => {
            const allowance = variableAllowances.get(categoryId);
            if (allowance == null) return null;
            const left = allowance - spent;
            return (
              <p className={`mt-1 text-[11px] ${left < 0 ? "text-red-400" : "text-gray-400"}`}>
                {money(Math.abs(left))} {left < 0 ? t("over") : t("left")}
              </p>
            );
          };
          return (
            <section className={`${card} ${wideWidgets.includes("categories") ? "lg:col-span-2" : ""}`} style={{ order: widgetOrder.indexOf("categories") }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className={cardTitle}>{t("topCategories")}</h2>
            <div role="group" aria-label={t("categoryViewHint")} className="inline-flex shrink-0 rounded-full bg-gray-100 p-0.5 dark:bg-white/10">
              {([
                { value: "bars", label: t("categoryViewBars"), Icon: ListBulletIcon },
                { value: "rings", label: t("categoryViewRings"), Icon: ChartPieIcon },
              ] as const).map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-pressed={categoryView === value}
                  disabled={savingCategoryView}
                  onClick={async () => {
                    if (categoryView === value || savingCategoryView) return;
                    setSavingCategoryView(true);
                    setCategoryView(value);
                    try {
                      await saveCategoryView(user.id, value);
                    } catch {
                      setCategoryView(categoryView);
                      showError(t("categoryViewSaveError"));
                    } finally {
                      setSavingCategoryView(false);
                    }
                  }}
                  className={`grid size-9 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-flow-primary ${categoryView === value ? "bg-white text-gray-900 shadow-sm dark:bg-white/15 dark:text-white" : "text-gray-600 dark:text-gray-300"}`}
                >
                  <Icon aria-hidden="true" className="size-[17px]" />
                </button>
              ))}
            </div>
          </div>
          {categoryView === "rings" && (
            <>
            <p className="mt-1 text-xs text-gray-500">{t("sinceDate", { date: formatDayMonth(cardStart, locale) })}</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {cardTop.map((slice, index) => {
                const share = cardTotals.netSpend ? Math.round((slice.amount / cardTotals.netSpend) * 100) : 0;
                const label = locale === "fr" ? slice.category.name : categoryDisplayName(slice.category);
                return (
                  <Link key={slice.category.id} href={`/transactions?category=${slice.category.id}&month=${cardKey}`} className="min-w-0 text-center">
                    <CategoryRing share={share} color={slice.category.color} delay={index * 90}>
                      <button
                        type="button"
                        aria-label={t("monthlyAverage", { amount: label })}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setAverageCategoryId(slice.category.id);
                        }}
                        className="flex items-center justify-center"
                      >
                        <CategoryIcon name={label} className="h-6 w-6" />
                      </button>
                    </CategoryRing>
                    <p className="mt-2 text-sm font-bold tabular-nums" style={{ color: slice.category.color }}>{locale === "fr" ? `${share} %` : `${share}%`}</p>
                    <p className="mt-1 truncate text-xs text-gray-500">{label}</p>
                    <p className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">{money(slice.amount)}</p>
                    {allowanceHint(slice.category.id, slice.amount)}
                  </Link>
                );
              })}
            </div>
            </>
          )}
          {categoryView === "bars" && (
            <div className="mt-3 space-y-3">
              {cardRows.map((slice, index) => {
                const share = cardTotals.netSpend ? Math.round((slice.amount / cardTotals.netSpend) * 100) : 0;
                const label = locale === "fr" ? slice.category.name : categoryDisplayName(slice.category);
                return (
                  <Link key={slice.category.id} href={`/transactions?category=${slice.category.id}&month=${cardKey}`} className={`block ${index >= 5 && !categoriesOpen ? "max-lg:hidden" : ""}`}>
                    <div className="flex items-center gap-2 text-sm">
                      <button
                        type="button"
                        aria-label={t("monthlyAverage", { amount: label })}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setAverageCategoryId(slice.category.id);
                        }}
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: slice.category.color }}
                      />
                      <span className="min-w-0 flex-1 truncate text-gray-900 dark:text-white">{label}</span>
                      <span className="tabular-nums text-gray-900 dark:text-white">{money(slice.amount)}</span>
                      <span className="w-10 text-right text-xs text-gray-500">{locale === "fr" ? `${share} %` : `${share}%`}</span>
                    </div>
                    <ShareBar share={share} color={slice.category.color} delay={index * 90} />
                    {allowanceHint(slice.category.id, slice.amount)}
                  </Link>
                );
              })}
            </div>
          )}
          {cardSlices.length === 0 && <p className="mt-3 text-sm text-gray-500">{t("noTransactions")}</p>}
          {cardSlices.length > (categoryView === "rings" ? 3 : 5) && (
            <button type="button" onClick={() => setCategoriesOpen((open) => !open)} className={`mt-4 text-[15px] font-medium text-flow-primary ${categoryView === "bars" && cardSlices.length <= 8 ? "lg:hidden" : ""}`}>
              {categoriesOpen ? t("showFewer") : `${t("viewAllCategories")} ›`}
            </button>
          )}
            </section>
          );
        })()}

        {widgetOrder.includes("transactions") && (() => {
          const view = onCharts ? chartView : null;
          const cardOperations = view?.latestOperations ?? latestOperations;
          const cardCount = view?.transactions.length ?? transactions.length;
          const cardKey = view?.key ?? monthKey;
          return (
            <section className={`${card} ${wideWidgets.includes("transactions") ? "lg:col-span-2" : ""}`} style={{ order: widgetOrder.indexOf("transactions") }}>
          <h2 className={cardTitle}>{t("latestOperations")}</h2>
          <div className="mt-2 lg:grid lg:grid-cols-2 lg:gap-x-6">
            {cardOperations.map((transaction, index) => {
              const category = categories.find((item) => item.id === transaction.categoryId);
              const categoryName = category ? (locale === "fr" ? category.name : categoryDisplayName(category)) : t("uncategorized");
              const iconName = category ? `${category.name} ${categoryDisplayName(category)}` : "Other";
              const rowClassName = `${index >= 5 ? "hidden lg:flex" : "flex"} w-full items-center gap-3 py-2.5 text-left ${index > 0 ? "border-t border-gray-200 dark:border-white/10 lg:border-t-0" : ""}`;
              const content = (
                <>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: category?.color ?? "#6B7280" }}>
                    <CategoryIcon name={iconName} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{transaction.name || transaction.merchant}</span>
                    <span className="block truncate text-xs text-gray-500">{categoryName} · {formatDayMonth(transaction.date, locale)}</span>
                  </span>
                  <span className={`shrink-0 text-sm font-semibold tabular-nums ${transaction.amountCents > 0 ? "text-[#34D399]" : "text-gray-900 dark:text-white"}`}>
                    {discreetAmounts() ? HIDDEN_AMOUNT : transaction.amountCents > 0 ? `+${money(transaction.amountCents)}` : transaction.amountCents < 0 ? `−${money(Math.abs(transaction.amountCents))}` : money(0)}
                  </span>
                </>
              );
              return onCharts ? (
                <Link key={transaction.id} href={`/transactions?month=${cardKey}`} className={rowClassName}>{content}</Link>
              ) : (
                <button key={transaction.id} type="button" aria-haspopup="dialog" className={rowClassName} onClick={() => setEditingTransaction(transaction)}>
                  {content}
                </button>
              );
            })}
            {cardOperations.length === 0 && <p className="py-2 text-sm text-gray-500">{t("noTransactions")}</p>}
          </div>
          {cardCount > 5 && (
            <Link href={`/transactions?month=${cardKey}`} className={`mt-2 block text-[15px] font-medium text-flow-primary ${cardCount <= 10 ? "lg:hidden" : ""}`}>
              {t("viewTransactions", { count: cardCount })} ›
            </Link>
          )}
            </section>
          );
        })()}

        {widgetOrder.includes("upcoming") && (() => {
          const view = onCharts ? chartView : null;
          const cardUpcoming = view?.upcoming ?? upcoming;
          const cardTotal = view?.upcomingTotal ?? upcomingTotal;
          const cardDates = [...cardUpcoming.reduce((groups, charge) => {
            const list = groups.get(charge.due) ?? [];
            list.push(charge);
            groups.set(charge.due, list);
            return groups;
          }, new Map<string, typeof cardUpcoming>())];
          return (
            <section className={`${card} ${wideWidgets.includes("upcoming") ? "lg:col-span-2" : ""}`} style={{ order: widgetOrder.indexOf("upcoming") }}>
          <div className="flex items-center justify-between gap-3">
            <h2 className={cardTitle}>{t("upcoming")}</h2>
            <p className="money shrink-0 rounded-full bg-[#6D4AFF] px-3 py-1.5 text-[13px] font-semibold leading-none text-white">{money(cardTotal)}</p>
          </div>
          <div className="mt-4 space-y-2">
            {cardDates.map(([due, chargesOnDay], index) => {
              const dayTotal = chargesOnDay.reduce((sum, charge) => sum + charge.amountCents, 0);
              return (
                <div key={due} className={`${index >= 3 && !upcomingOpen ? "hidden lg:flex" : "flex"} items-center gap-3 rounded-[18px] bg-gray-100 px-3 py-3 dark:bg-[#23262F]`}>
                  <span className="w-12 shrink-0 text-[13px] leading-5 text-gray-500">{formatDayMonth(due, locale)}</span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {chargesOnDay.map((charge) => (
                      <div key={`${charge.label}-${charge.amountCents}`} className="flex items-baseline justify-between gap-3 text-[15px] leading-5">
                        <span className="min-w-0 truncate text-gray-900 dark:text-white">{charge.label}</span>
                        <span className="shrink-0 tabular-nums text-gray-900 dark:text-white">{money(charge.amountCents)}</span>
                      </div>
                    ))}
                    {chargesOnDay.length > 1 && (
                      <div className="mt-1 flex justify-end border-t border-gray-300/80 pt-1.5 dark:border-white/10">
                        <span className="rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium tabular-nums leading-4 text-gray-500 dark:bg-white/10 dark:text-gray-300">
                          {money(dayTotal)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {cardDates.length === 0 && <p className="text-sm text-gray-500">{t("noPayments")}</p>}
          </div>
          {cardDates.length > 3 && (
            <button type="button" onClick={() => setUpcomingOpen((open) => !open)} className="mt-4 text-[15px] font-medium text-flow-primary lg:hidden">
              {upcomingOpen ? t("showFewer") : `${t("viewAllPayments")} ›`}
            </button>
          )}
            </section>
          );
        })()}

        {widgetOrder.includes("chart") && (() => {
          const view = onCharts ? chartView : null;
          const cardMonths = view?.monthAnchors ?? months;
          const cardMax = view?.chartMax ?? chartMax;
          const cardKey = view?.key ?? monthKey;
          const cardSpent = view?.totals.netSpend ?? totals.netSpend;
          const cardUnfinished = view?.unfinished ?? unfinished;
          return (
            <section className={`${card} ${wideWidgets.includes("chart") ? "lg:col-span-2" : ""}`} style={{ order: widgetOrder.indexOf("chart") }}>
              <h2 className={cardTitle}>{view ? t("spent") : t("sixMonths")}</h2>
              <div className="mt-4 flex h-28 items-end gap-2 lg:h-48">
                {cardMonths.map((monthAnchor, index) => {
                  const key = monthAnchor.slice(0, 7);
                  const amount = totalsFor(accountHistory.filter((row) => monthOf(row.date) === key), currency).netSpend;
                  const selected = key === cardKey;
                  return (
                    <div key={monthAnchor} className="flex flex-1 flex-col items-center gap-1">
                      <ColumnBar height={Math.max((amount / cardMax) * 100, amount > 0 ? 8 : 4)} color={selected ? "#FF2D8A" : "#A855F7"} delay={index * 70} title={money(amount)} />
                      <span className="text-[10px] capitalize text-gray-500">{formatShortMonth(key, locale)}</span>
                      <span className="hidden text-[11px] tabular-nums text-gray-500 lg:block">{money(amount)}</span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-sm text-gray-500">{t("recorded", { month: formatMonthLabel(cardKey, locale), amount: money(cardSpent) })}</p>
              {cardUnfinished && <p className="mt-1 text-[11px] text-gray-500">{t("unfinished")}</p>}
            </section>
          );
        })()}

        {widgetOrder.includes("savings") && (() => {
          const view = onCharts ? chartView : null;
          const cardSavings = view?.savings ?? savings;
          return (
            <section className={`${card} ${wideWidgets.includes("savings") ? "lg:col-span-2" : ""}`} style={{ order: widgetOrder.indexOf("savings") }}>
              <h2 className={cardTitle}>{t("savings")}</h2>
              <div className="mt-4 flex items-center gap-3">
                <div className="w-[7.5rem] shrink-0 sm:w-44">
                  <p className={`text-[22px] font-bold leading-none tracking-tight tabular-nums sm:text-[28px] ${cardSavings.totalCents < 0 ? "text-red-400" : "text-[#34D399]"}`}>{money(cardSavings.totalCents)}</p>
                  <p className="mt-2 text-sm leading-snug text-gray-500">
                    {cardSavings.from && cardSavings.to
                      ? t(cardSavings.from === cardSavings.to ? "savedIn" : "savedBetween", {
                        start: formatShortMonth(cardSavings.from, locale),
                        end: formatShortMonth(cardSavings.to, locale),
                      })
                      : t("unfinished")}
                  </p>
                </div>
                <div className="money min-w-0 flex-1">
                  <SavingsChart points={cardSavings.rows} labels={cardSavings.rows.map((row) => formatShortMonth(row.month, locale))} />
                </div>
              </div>
            </section>
          );
        })()}

        {widgetOrder.includes("merchants") && (() => {
          const view = onCharts ? chartView : null;
          const cardMerchants = view?.merchants ?? merchants;
          const cardKey = view?.key ?? monthKey;
          return (
            <section className={`${card} ${wideWidgets.includes("merchants") ? "lg:col-span-2" : ""}`} style={{ order: widgetOrder.indexOf("merchants") }}>
          <h2 className={cardTitle}>{t("topMerchants")}</h2>
          <div className="mt-3 space-y-3">
            {cardMerchants.slice(0, 8).map(([name, info], index) => (
              <Link key={name} href={`/transactions?month=${cardKey}`} className={`${index >= 3 ? "hidden lg:flex" : "flex"} items-center gap-3 text-sm`}>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-flow-primary/15 text-xs font-semibold text-flow-primary">{name.slice(0, 1)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-gray-900 dark:text-white">{name}</span>
                  <span className="text-[11px] text-gray-500">{info.count === 1 ? t("oneTransaction") : t("transactionCount", { count: info.count })}</span>
                </span>
                <span className="tabular-nums font-medium text-gray-900 dark:text-white">{money(info.total)}</span>
              </Link>
            ))}
            {cardMerchants.length === 0 && <p className="text-sm text-gray-500">{t("noMerchants")}</p>}
          </div>
            </section>
          );
        })()}

        {widgetOrder.includes("figures") && (() => {
          const view = onCharts ? chartView : null;
          const cardTotals = view?.totals ?? totals;
          const cardDays = view?.days ?? days;
          const cardChange = view ? view.change : change;
          const cardPrevious = view?.previousTotals ?? previousTotals;
          return (
            <section className={`${card} ${wideWidgets.includes("figures") ? "lg:col-span-2" : ""}`} style={{ order: widgetOrder.indexOf("figures") }}>
              <button type="button" onClick={() => setDetailsOpen((open) => !open)} className={`flex w-full items-center justify-between ${cardTitle} lg:pointer-events-none`} aria-expanded={detailsOpen}>
                {t("moreFigures")}
                <span className="lg:hidden" aria-hidden="true">{detailsOpen ? "⌃" : "›"}</span>
              </button>
              <div className={`mt-3 space-y-2 text-sm ${detailsOpen ? "" : "hidden lg:block"}`}>
                {[
                  [t("cashFlow"), money(cardTotals.cashFlow)],
                  [t("dailyAverage"), money(Math.round(cardTotals.netSpend / cardDays))],
                  [t("perTransaction"), money(cardTotals.count ? Math.round(cardTotals.netSpend / cardTotals.count) : 0)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-3">
                    <span className="text-gray-500">{label}</span>
                    <span className="tabular-nums text-gray-900 dark:text-white">{value}</span>
                  </div>
                ))}
                <p className="text-gray-500">
                  {cardChange == null
                    ? t("noComparison")
                    : t(cardChange > 0 ? "up" : "down", { amount: money(Math.abs(cardTotals.netSpend - cardPrevious.netSpend)), percent: Math.abs(cardChange) })}
                </p>
              </div>
            </section>
          );
        })()}
        {widgetOrder.length === 0 && (
          <div className="px-1">
            <p className="text-sm text-gray-500">{t("noWidgets")}</p>
            {onCharts && <Link href="/parameters#charts-widgets" className="mt-3 inline-flex rounded-full bg-flow-primary px-4 py-2 text-sm font-semibold text-white">{t("chooseWidgets")}</Link>}
          </div>
        )}
      </main>
      <BottomNav />
      {editingTransaction && (
        <CategoryPicker
          categories={categories}
          title={editingTransaction.name || editingTransaction.merchant}
          label={editingTransaction.name || editingTransaction.merchant}
          currentCategoryId={editingTransaction.categoryId}
          saving={savingTransactionCategory}
          onClose={() => {
            if (!savingTransactionCategory) setEditingTransaction(null);
          }}
          onSave={saveTransactionCategory}
        />
      )}
      {balanceOpen && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/40 px-4 py-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={() => setBalanceOpen(false)}>
          <form
            role="dialog"
            aria-label={t("balanceTitle")}
            className="my-auto max-h-full w-full max-w-md overflow-y-auto rounded-3xl bg-white p-4 dark:bg-[#18191E]"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              void (async () => {
                setSavingBalance(true);
                try {
                  const cents = parseOpeningInput(balanceDraft);
                  const editedMonth = balanceMonth || monthKey;
                  const saved = openings[editedMonth];
                  if (cents == null) {
                    if (saved != null) await deleteMonthOpening(user.id, editedMonth);
                  } else if (cents !== saved && !(saved == null && cents === balanceBaseline)) {
                    await saveMonthOpening(user.id, editedMonth, cents);
                  } else {
                    setBalanceOpen(false);
                    return;
                  }
                  setOpenings((current) => {
                    const next = { ...current };
                    if (cents == null) delete next[editedMonth];
                    else next[editedMonth] = cents;
                    return next;
                  });
                  invalidateBudgetCache();
                  setBalanceOpen(false);
                } catch (error) {
                  const message = error instanceof Error ? error.message : "";
                  showError(message.includes("Enter an amount") ? t("amountError") : message || t("amountError"));
                } finally {
                  setSavingBalance(false);
                }
              })();
            }}
          >
            <p className="text-sm font-semibold text-gray-900 dark:text-white">{t("balanceTitle")}</p>
            <p className="mt-1 text-xs text-gray-500">{monthStart === "salary" ? t("balanceHintSalary") : t("balanceHintCalendar")}</p>
            <div className="mt-3 flex gap-2">
              <input
                autoFocus
                inputMode="decimal"
                aria-label={t("balanceTitle")}
                value={balanceDraft}
                onChange={(event) => setBalanceDraft(event.target.value)}
                placeholder={locale === "fr" ? "-200,50" : "-200.50"}
                className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
              />
              <button
                type="button"
                aria-label={t("toggleSign")}
                onClick={() => setBalanceDraft((current) => {
                  const trimmed = current.trim();
                  if (!trimmed) return "-";
                  return trimmed.startsWith("-") ? trimmed.slice(1) : `-${trimmed}`;
                })}
                className="rounded-xl bg-gray-100 px-3 text-sm font-semibold text-gray-800 dark:bg-white/10 dark:text-gray-100"
              >
                ±
              </button>
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setBalanceOpen(false)} className="flex-1 rounded-xl bg-gray-100 px-3 py-2 text-sm font-medium text-gray-800 dark:bg-white/10 dark:text-gray-100">{t("cancel")}</button>
              <button type="submit" disabled={savingBalance} className="flex-1 rounded-xl bg-flow-primary px-3 py-2 text-sm font-medium text-white disabled:opacity-50">{t("save")}</button>
            </div>
          </form>
        </div>,
        document.body,
      )}
      {averageCategoryId && averageBreakdown && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/40 px-4 py-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={() => setAverageCategoryId(null)}>
          <div role="dialog" aria-label={t("monthlyAverage", { amount: money(averageBreakdown.average) })} className="my-auto max-h-full w-full max-w-md overflow-y-auto rounded-3xl bg-white p-4 dark:bg-[#18191E]" onClick={(event) => event.stopPropagation()}>
            <p className="text-sm font-semibold text-gray-900 dark:text-white">{averageCategory ? (locale === "fr" ? averageCategory.name : categoryDisplayName(averageCategory)) : t("category")}</p>
            <p className="mt-1 text-xs text-gray-500">{t("monthlyAverage", { amount: money(averageBreakdown.average) })}</p>
            <div className="mt-3 space-y-1">
              {averageBreakdown.months.map((month) => (
                <div key={month.month} className={`flex items-baseline justify-between gap-3 rounded-xl px-2 py-1.5 text-sm ${month.outlier ? "bg-red-400/10" : ""}`}>
                  <span className="text-gray-900 dark:text-white">{formatMonthLabel(month.month, locale)}</span>
                  {month.outlier && <span className="text-[11px] font-medium text-red-400">{t("unusual")}</span>}
                  <span className={`tabular-nums ${month.outlier ? "text-red-400" : "text-gray-900 dark:text-white"}`}>{money(month.cents)}</span>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setAverageCategoryId(null)} className="mt-4 w-full rounded-xl bg-gray-100 px-3 py-2 text-sm font-medium text-gray-800 dark:bg-white/10 dark:text-gray-100">{t("close")}</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

