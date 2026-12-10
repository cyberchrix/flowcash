"use client";

import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUpIcon, ChartPieIcon, ListBulletIcon } from "@heroicons/react/24/outline";
import { Header } from "@/components/Header";
import { LoadingScreen } from "@/components/LoadingScreen";
import { BottomNav } from "@/components/BottomNav";
import { Odometer } from "@/components/finance/Odometer";
import { ForecastPopup } from "@/components/finance/ForecastPopup";
import { AccountBalanceCard } from "@/components/finance/AccountBalanceCard";
import { AccountSelect } from "@/components/finance/AccountSelect";
import { accountChoiceKey, accountKey, accountName, collectAccounts, openingApplies, rememberAccounts, settleAccounts } from "@/lib/finance/accounts";
import { useAccountChoice } from "@/hooks/useAccountChoice";
import { BANK_SETUP_PATH, needsBankSetup } from "@/lib/bankSetup";
import { PeriodAlertCard } from "@/components/finance/PeriodAlertCard";
import { BudgetRiskCard } from "@/components/finance/BudgetRiskCard";
import { CategoryDonutCard } from "@/components/finance/CategoryDonutCard";
import { OperationsCard, type OperationSearchPeriod } from "@/components/finance/OperationsCard";
import { MonthLedgerCard } from "@/components/finance/MonthLedgerCard";
import { ColumnBar, CategoryRing, ShareBar } from "@/components/finance/ShareBar";
import { SavingsChart } from "@/components/finance/SavingsChart";
import { CategoryIcon } from "@/components/finance/categoryIcon";
import { ChartRange } from "@/components/finance/ChartRange";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/contexts/ToastContext";
import { getCategories } from "@/lib/supabase/categories";
import { getCategoryBudgets } from "@/lib/supabase/budgets";
import { getExpenses } from "@/lib/supabase/expenses";
import { deleteMonthOpening, getMonthOpenings, saveMonthOpening } from "@/lib/supabase/openings";
import { loadCategoryView, loadHomeWidgets, loadMonthStart, saveCategoryView, storedHomeLayout } from "@/lib/supabase/settings";
import { visibleHomeWidgets } from "@/lib/finance/homeWidgets";
import { ensureTransactionSync, getTransactions, loadLatestImportAt, updateTransactionCategory } from "@/lib/supabase/transactions";
import { CategoryPicker, type PickerCategory } from "@/components/transactions/CategoryPicker";
import { categorizeWithModel } from "@/lib/transactions/categorizeWithModel";
import { categoryAllowanceCents, fixedChargeStatus, fixedPlannedCents, PlannedCharge, proratedAllowance } from "@/lib/finance/budget";
import { budgetRisks } from "@/lib/finance/budgetRisk";
import { percentChange } from "@/lib/finance/insights";
import { invalidateBudgetCache } from "@/lib/finance/budgetCache";
import { ASSISTANT_FORECAST_KEY } from "@/lib/finance/assistantSource";
import { accountBalance } from "@/lib/finance/accountBalance";
import { clipForecastDays, forecastStats, type ForecastOperation } from "@/lib/finance/forecastView";
import { periodAlert } from "@/lib/finance/periodAlert";
import { chargesFromExpenses } from "@/lib/finance/periodOutlook";
import { paydayTrough, fixedChargePeriod, spreadRemainder } from "@/lib/finance/paydayTrough";
import { monthLedger } from "@/lib/finance/monthLedger";
import { forecastBudgetsFromRows, forecastVariableSpending, variableSpendingTrend } from "@/lib/finance/variableForecast";
import { categoryDonut } from "@/lib/finance/categoryDonut";
import { monthFlowsFromTransactions, openingAccountKey, openingBalanceCents, openingFromBankBalance, openingRecordsForAccount, parseOpeningInput, salaryLeftCents, type MonthFlow, type MonthOpening } from "@/lib/finance/openingBalance";
import { formatISODate, inclusiveDays, PeriodUnit, rangeFor, shiftAnchor, shiftCalendarMonths, shiftDate } from "@/lib/finance/period";
import { accountPaydayRule } from "@/lib/finance/accountPayday";
import { monthStartForRule, MonthStart, paydayByFundedMonth, salaryFetchStart, transactionMonth } from "@/lib/finance/salaryPeriod";
import { budgetHistoricalAverage, categoryAverageMonths, operationCountByCategory, savingsByMonth, spendByCategory, SpendingTransaction, totalsFor } from "@/lib/finance/spending";
import { categoryRoot, incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { budgetWatchCategoryIds, categoryDisplayName, isVariableExpenseLabel } from "@/lib/transactions/categoryNames";
import { normalizeSearchText } from "@/lib/transactions/normalize";
import { displayMerchant } from "@/lib/transactions/suggestCategory";
import { useLocale } from "@/contexts/LocaleContext";
import { useDiscreet } from "@/hooks/useDiscreet";
import { discreetAmounts, HIDDEN_AMOUNT } from "@/lib/discreet";
import { formatDayMonth, formatLongDayMonth, formatMoney, formatMonthLabel, formatMonthName, formatNumericDayMonth, formatShortMonth } from "@/lib/i18n/messages";

export const dynamic = "force-dynamic";

type CategoryRow = PickerCategory;
type HistoryRow = SpendingTransaction & { name: string; fullLabel: string; accountId: string; accountName: string };

function newestOperationsFirst(left: HistoryRow, right: HistoryRow) {
  return right.date.localeCompare(left.date) || right.id.localeCompare(left.id);
}

function toHistoryRow(row: { id: string; transaction_date: string; amount_cents: number | string; kind: HistoryRow["kind"]; category_id: string | null; normalized_merchant: string; full_label: string; currency?: string | null; account_number: string | null; account_label: string | null }): HistoryRow {
  return {
    id: row.id,
    date: row.transaction_date,
    amountCents: Number(row.amount_cents),
    kind: row.kind,
    categoryId: row.category_id,
    merchant: row.normalized_merchant,
    name: displayMerchant(row.full_label || row.normalized_merchant),
    fullLabel: row.full_label || row.normalized_merchant,
    currency: row.currency || "EUR",
    accountId: accountKey(row.account_number, row.account_label),
    accountName: accountName(row.account_number, row.account_label),
  };
}

function synthesisCategoryHref(month: string, selected: string, others: string[]) {
  const ids = (selected === "others" ? others : [selected]).map((id) => id === "none" ? "uncategorized" : id);
  return synthesisOperationsHref(month, ids);
}

function synthesisOperationsHref(month: string, ids: string[]) {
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
  const { showError, showSuccess } = useToast();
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
  const [sharedCharges, setSharedCharges] = useState<PlannedCharge[]>([]);
  const [openings, setOpenings] = useState<MonthOpening[]>([]);
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [bookedForBalanceCorrection, setBookedForBalanceCorrection] = useState<MonthFlow | null>(null);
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
  const widgetBoard = onCharts ? widgetLayout.charts : widgetLayout;
  const widgetOrder = useMemo(() => visibleHomeWidgets(widgetBoard), [widgetBoard]);
  const wideWidgets = widgetBoard.wide;
  const [opsTab, setOpsTab] = useState<"posted" | "upcoming">("posted");
  const [operationsPage, setOperationsPage] = useState({ accountId: "", count: 5 });
  const [operationsSearch, setOperationsSearch] = useState<{ query: string; period: OperationSearchPeriod }>({ query: "", period: "all" });
  const [spendFilter, setSpendFilter] = useState<string | null>(null);
  const [chartRange, setChartRange] = useState<{ start: string; end: string } | null>(null);
  const [chartYear, setChartYear] = useState<number | null>(null);
  const [balanceMonth, setBalanceMonth] = useState("");
  const [balanceBaseline, setBalanceBaseline] = useState(0);
  const balanceFolded = useRef(false);
  const [balanceCollapsed, setBalanceCollapsed] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const balanceStickyRef = useRef<HTMLDivElement>(null);
  const balancingScroll = useRef(false);
  const keepCollapsed = useRef(false);
  const unit: PeriodUnit = "month";
  const [anchor, setAnchor] = useState(() => formatISODate(new Date()));
  const [forecastOpen, setForecastOpen] = useState(false);
  const [assistantForecastMonth, setAssistantForecastMonth] = useState<string | null>(null);
  const initialPaydayAnchor = useRef(true);
  const [loading, setLoading] = useState(true);
  const currency = "EUR";

  useEffect(() => {
    if (authLoading) return;
    if (!user) router.push("/auth");
    else if (needsBankSetup(user)) router.replace(BANK_SETUP_PATH);
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user) return;
    loadLatestImportAt(user.id).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    if (onCharts || !user) return;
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
  }, [onCharts, user]);

  const today = formatISODate(new Date());
  const range = rangeFor(unit, anchor, 1);
  const previousAnchor = shiftAnchor(unit, anchor, -1, 1);
  const previousRange = rangeFor(unit, previousAnchor, 1);
  const storedPaydayRule = accountPaydayRule(user?.id ?? "");
  const rangeEnd = storedPaydayRule && storedPaydayRule.kind !== "calendar" ? shiftAnchor("month", range.end, 2) : range.end;
  const fetchEnd = onCharts ? "2099-12-31" : rangeEnd < today ? today : rangeEnd;

  useEffect(() => {
    if (!user) return;
    let active = true;
    loadHomeWidgets(user.id).then((layout) => {
      if (active) setWidgetLayout(layout);
    }).catch(() => {
      if (active) setWidgetLayout(storedHomeLayout());
    });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!user) return;
      const savedMonthStart = await loadMonthStart(user.id);
      setMonthStart(savedMonthStart);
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
      setSharedCharges(chargesFromExpenses(expenseRows ?? []));
      setOpenings(openingRows);
      const mapped = rows.map(toHistoryRow);
      setHistory(mapped);
      if (!onCharts && initialPaydayAnchor.current) {
        initialPaydayAnchor.current = false;
        const { selectedId: selected } = settleAccounts(
          collectAccounts(mapped),
          localStorage.getItem(accountChoiceKey(user.id, "selected")),
          localStorage.getItem(accountChoiceKey(user.id, "default")),
        );
        const rule = accountPaydayRule(user.id, selected);
        const start = monthStartForRule(savedMonthStart, rule);
        if (start === "salary") {
          const accountRows = selected ? mapped.filter((row) => row.accountId === selected) : mapped;
          const salaryIds = incomeCategoryIds(categoryRows.map((row) => ({ id: row.id, name: row.name, parentId: row.parent_id })));
          const dates = paydayByFundedMonth(accountRows, salaryIds, rule);
          const current = transactionMonth(today, dates, start, rule);
          if (current !== anchor.slice(0, 7)) setAnchor(`${current}-01`);
        }
      }
      setLoading(false);
      const synced = await ensureTransactionSync(user);
      const model = await categorizeWithModel();
      if (active && model.updated + synced > 0) {
        const fresh = await getTransactions(user.id, { start: historyStart, end: fetchEnd });
        if (active) setHistory(fresh.map(toHistoryRow));
      }
    };
    load();
    return () => { active = false; };
  }, [user, onCharts, range.start, fetchEnd, previousRange.start, previousRange.end, historyRevision, today]);

  const { selectedId, defaultId, selectAccount, ensureChoice } = useAccountChoice();
  const accounts = useMemo(() => rememberAccounts(user?.id ?? "", collectAccounts(history)), [history, user?.id]);
  const settled = useMemo(() => settleAccounts(accounts, selectedId, defaultId), [accounts, selectedId, defaultId]);
  // Openings, scheduled bills and budgets are stored without an account ID.
  const useSharedSettings = openingApplies(accounts.map(({ id }) => id), settled.selectedId, settled.defaultId);
  const charges = useSharedSettings ? sharedCharges : [];
  useEffect(() => {
    ensureChoice(accounts);
  }, [accounts, ensureChoice]);
  const accountHistory = useMemo(
    () => settled.selectedId ? history.filter((row) => row.accountId === settled.selectedId) : history,
    [history, settled.selectedId],
  );
  const operationsHistory = useMemo(
    () => accountHistory.filter(({ date }) => date <= today).sort(newestOperationsFirst),
    [accountHistory, today],
  );
  const operationSearchText = useMemo(
    () => new Map(operationsHistory.map(({ id, name, merchant }) => [id, normalizeSearchText(`${name} ${merchant}`)])),
    [operationsHistory],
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
  const forecastBudgets = useMemo(() => useSharedSettings ? forecastBudgetsFromRows(budgets) : [], [budgets, useSharedSettings]);
  const budgetParents = useMemo(() => new Map(categories.map((category) => [category.id, category.parentId])), [categories]);
  const allowanceCents = categoryAllowanceCents(forecastBudgets, range, budgetParents);
  const { start: periodStart, end: periodEnd } = fixedChargePeriod(monthKey, monthStart, paydays, paydayRule);
  const planned = fixedPlannedCents(charges, { start: periodStart, end: periodEnd });
  const plannedTotal = allowanceCents + planned.cents;
  const balanceAccountKey = openingAccountKey(settled.selectedId);
  const openingRecords = useMemo(
    () => openingRecordsForAccount(openings, balanceAccountKey, useSharedSettings),
    [openings, balanceAccountKey, useSharedSettings],
  );
  const openingMap = useMemo(() => new Map([...openingRecords].map(([month, row]) => [month, row.amountCents])), [openingRecords]);
  const beforePayday = openingBalanceCents(monthKey, flows, openingMap);
  const periodDebits = transactions.map((transaction) => ({ ...transaction, merchant: `${transaction.merchant} ${transaction.name}` }));
  const { upcoming, paid } = fixedChargeStatus(
    charges,
    { start: periodStart, end: periodEnd },
    periodDebits.filter((row) => row.currency === currency),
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
  const budgetRisk = widgetOrder.includes("budgetRisk") && (onCharts || periodKind === "current") ? (() => {
    // The risk card always covers one current budget period, including in Charts.
    const key = onCharts ? monthOf(today) : monthKey;
    const { start, end } = onCharts ? fixedChargePeriod(key, monthStart, paydays, paydayRule) : { start: periodStart, end: periodEnd };
    const scopedDebits = onCharts
      ? accountHistory.filter((row) => row.date >= start && row.date <= today && monthOf(row.date) === key)
      : transactions;
    return {
      key,
      start,
      end,
      ...budgetRisks({
        range: { start, end },
        today,
        currency,
        categories,
        transactions: onCharts ? scopedDebits.map((row) => ({ ...row, merchant: `${row.merchant} ${row.name}` })) : periodDebits,
        charges,
        includeUpcoming: useSharedSettings,
        budgets: forecastBudgets,
        watchedIds: budgetWatchCategoryIds(categories),
      }),
    };
  })() : null;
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

  const latestOperations = [...transactions].sort(newestOperationsFirst).slice(0, 10);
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

  const variableProjection = periodKind === "current" ? forecastVariableSpending({
    transactions: accountHistory, categories, upcoming, budgets: forecastBudgets,
    range: { start: periodStart, end: periodEnd }, currentKey: monthKey, today, monthOf, currency,
  }) : null;
  const variableCents = variableProjection?.remainingCents ?? 0;
  const variableTrend = forecastOpen && variableProjection?.rows.length
    ? variableSpendingTrend({
        transactions: accountHistory,
        categoryIds: new Set(variableProjection.rows.flatMap((row) => row.categoryIds)),
        currency,
        period: monthKey,
        periodStart,
        today,
        monthStart,
        paydays,
        paydayRule,
      })
    : undefined;
  const variableRows = variableProjection
    ? variableProjection.rows
      .filter((row) => row.remainingCents > 0)
      .map((row) => {
        const category = categories.find((item) => item.id === row.id);
        return {
          label: category ? (locale === "fr" ? category.name : categoryDisplayName(category)) : row.id,
          usualCents: row.typicalCents,
          limitCents: row.limitCents,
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

  if (authLoading || loading || (user && needsBankSetup(user))) {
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
  const openBalance = (key = monthKey, cents = beforePayday, booked: MonthFlow | null = null) => {
    const decimal = locale === "fr" ? "," : ".";
    const displayedCents = booked ? balance.currentCents : openingRecords.get(key)?.bankBalanceCents ?? cents;
    setBalanceMonth(key);
    setBalanceBaseline(cents);
    setBookedForBalanceCorrection(booked);
    setBalanceDraft(`${displayedCents < 0 ? "-" : ""}${(Math.abs(displayedCents) / 100).toFixed(2).replace(".", decimal)}`);
    setBalanceOpen(true);
  };
  const card = "rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]";
  const cardTitle = "text-[17px] font-semibold leading-snug tracking-tight text-gray-900 dark:text-white";

  function periodBounds(key: string) {
    return fixedChargePeriod(key, monthStart, paydays, paydayRule);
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
      periodTransactions.filter((row) => row.currency === currency).map((transaction) => ({ ...transaction, merchant: `${transaction.merchant} ${transaction.name}` })),
    );
    const periodUpcomingTotal = periodUpcoming.reduce((sum, charge) => sum + charge.amountCents, 0);
    const opening = openingBalanceCents(first, flows, openingMap);
    const periodBalance = accountBalance({
      openingCents: opening,
      incomeCents: periodTotals.income,
      spentCents: periodTotals.netSpend,
      upcomingCents: periodUpcomingTotal,
    });
    const allowanceRange = { start: rangeFor("month", `${first}-01`, 1).start, end: rangeFor("month", `${last}-01`, 1).end };
    const periodAllowanceCents = categoryAllowanceCents(forecastBudgets, allowanceRange, budgetParents);
    const periodPlanned = fixedPlannedCents(charges, window);
    const focusKey = keys.includes(monthKey) ? monthKey : last;
    const focus = periodBounds(focusKey);
    const reserveVariable = kind === "current" && keys.includes(monthKey);
    const periodForecast = {
      ...periodBalance,
      forecastCents: periodBalance.forecastCents - (reserveVariable ? variableCents : 0),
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
      openingMonth: first,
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
      variableRemaining: reserveVariable ? variableCents : 0,
      projectedLeft: salaryLeftCents(focusKey, flows, openingMap) - (reserveVariable ? periodUpcomingTotal : 0),
      plannedTotal: periodAllowanceCents + periodPlanned.cents,
      ledger: periodLedger,
      monthAnchors,
      chartMax: periodChartMax,
      savings: periodSavings,
      merchants: [...merchantMap.entries()].sort((left, right) => right[1].total - left[1].total),
      latestOperations: [...periodTransactions].sort(newestOperationsFirst).slice(0, 10),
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
  const saveTransactionCategory = async (categoryId: string, keywords: readonly string[]) => {
    if (!editingTransaction || savingTransactionCategory) return;
    setSavingTransactionCategory(true);
    try {
      const { pattern, updated } = await updateTransactionCategory(user.id, editingTransaction.id, categoryId, keywords);
      setEditingTransaction(null);
      showSuccess(t(updated > 1 ? "transactionCategoryMatchesUpdated" : pattern ? "transactionCategoryAndRuleSaved" : "transactionCategorySaved", { count: updated }));
    } catch {
      showError(t("transactionCategorySaveError"));
    } finally {
      setHistoryRevision((revision) => revision + 1);
      setSavingTransactionCategory(false);
    }
  };

  return (
    <div className="relative mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-[#F5F7FA] px-4 dark:bg-[#0B0C10] lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none">
      <Header />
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
          variableRows={variableRows}
          variableTrend={variableTrend}
          money={money}
          locale={locale}
          t={t}
        />
      )}
      <main
        ref={mainRef}
        data-availo-synthesis-ready={onCharts ? undefined : ""}
        tabIndex={-1}
        onScroll={(event) => {
          if (onCharts) return;
          const y = event.currentTarget.scrollTop;
          setShowScrollTop(y > 240);
          if (balancingScroll.current) return;
          if (y > 0) keepCollapsed.current = false;
          if (keepCollapsed.current) return;
          const next = balanceFolded.current ? y > 0 : y > 96;
          if (next === balanceFolded.current) return;
          balanceFolded.current = next;
          setBalanceCollapsed(next);
        }}
        className="flex min-h-0 flex-1 touch-pan-y flex-col gap-4 overflow-x-hidden overflow-y-auto pt-[var(--availo-header)] pb-[calc(6.25rem+env(safe-area-inset-bottom))] [overflow-anchor:none] lg:grid lg:grid-cols-2 lg:pb-[max(1rem,env(safe-area-inset-bottom))] lg:content-start"
        onWheel={(event) => {
          if (!onCharts && balanceFolded.current && event.currentTarget.scrollTop <= 0 && event.deltaY < 0) {
            keepCollapsed.current = false;
            balanceFolded.current = false;
            setBalanceCollapsed(false);
          }
        }}
      >
        {widgetOrder.includes("balance") && !onCharts && (
          <div className="contents">
            {accounts.length > 1 && (
              <div className="-order-2 -mb-2 pt-4 lg:col-span-2">
                <AccountSelect
                  accounts={accounts}
                  selectedId={settled.selectedId}
                  defaultId={settled.defaultId}
                  onSelect={selectAccount}
                  chooseLabel={t("selectAccount")}
                  defaultLabel={t("defaultAccount")}
                  fallbackName={t("accountName")}
                  showAccountDetails
                />
              </div>
            )}
            <AccountBalanceCard
              balance={forecastBalance}
              periodKind={periodKind}
              forecastLabel={t("projectedOn", { date: formatNumericDayMonth(periodEnd, locale) })}
              money={money}
              onEditOpening={() => openBalance(monthKey, beforePayday)}
              onReconcileBankBalance={periodKind === "current" ? () => openBalance(monthKey, beforePayday, {
                incomeCents: balance.incomeCents, netSpendCents: balance.spentCents,
              }) : undefined}
              importedBalanceCents={openingRecords.get(monthKey)?.bankBalanceCents}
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
        {budgetRisk && (
          <div className={wideWidgets.includes("budgetRisk") ? "lg:col-span-2" : ""} style={{ order: widgetOrder.indexOf("budgetRisk") }}>
            <BudgetRiskCard
              hasBudget={budgetRisk.hasBudget}
              incompleteBudget={budgetRisk.incompleteBudget}
              insufficientHistory={budgetRisk.insufficientHistory}
              hasAlerts={budgetRisk.alerts.length > 0}
              rows={[
                ...budgetRisk.watched,
                ...budgetRisk.alerts.filter(({ categoryId }) => !budgetRisk.watched.some((risk) => risk.categoryId === categoryId)),
              ].map((risk) => {
                const category = categories.find((item) => item.id === risk.categoryId);
                return {
                  ...risk,
                  name: category ? (locale === "fr" ? category.name : categoryDisplayName(category)) : t("uncategorized"),
                  href: synthesisOperationsHref(budgetRisk.key, risk.categoryIds),
                  average: budgetHistoricalAverage(accountHistory, currency, budgetRisk.key, risk.categoryIds, monthOf),
                };
              })}
              periodStart={budgetRisk.start}
              periodEnd={budgetRisk.end}
              hideAmounts={discreetAmounts()}
              money={(cents) => discreetAmounts() ? HIDDEN_AMOUNT : money(cents)}
              onOpenForecast={!onCharts && forecastPath ? () => setForecastOpen(true) : undefined}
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
          const cardRemaining = view?.variableRemaining ?? variableCents;
          const cardKey = view?.key ?? monthKey;
          return (
            <div className={wideWidgets.includes("balance") ? "lg:col-span-2" : ""} style={{ order: widgetOrder.indexOf("balance") }}>
              <AccountBalanceCard
                balance={view?.forecastBalance ?? forecastBalance}
                periodKind={cardKind}
                forecastLabel={t("projectedOn", { date: formatLongDayMonth(view?.periodEnd ?? periodEnd, locale) })}
                money={money}
                onEditOpening={() => openBalance(view?.openingMonth ?? cardKey, view?.beforePayday ?? beforePayday)}
                importedBalanceCents={openingRecords.get(view?.openingMonth ?? cardKey)?.bankBalanceCents}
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
          if (!cardAlert || (!onCharts && cardAlert.kind === "safe" && !shortfall)) return null;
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
          const cardTransactions = onCharts ? view?.transactions ?? transactions
            : spendFilter ? transactions : operationsHistory;
          const cardSlices = view?.slices ?? slices;
          const cardUpcoming = (view?.upcoming ?? upcoming).filter(({ label }) => !isVariableExpenseLabel(label));
          const cardKey = view?.key ?? monthKey;
          const donut = categoryDonut(cardSlices.map((slice) => ({ id: slice.category.id, amountCents: slice.amount, count: slice.count })));
          const needle = onCharts ? "" : normalizeSearchText(operationsSearch.query);
          const searchPeriod = operationsSearch.period;
          const searchStart = onCharts || searchPeriod === "all" ? null
            : searchPeriod === "30d" ? shiftDate(today, -29)
            : shiftCalendarMonths(today, searchPeriod === "3m" ? -3 : -6);
          const posted = cardTransactions.filter((transaction) => {
            if (searchStart && transaction.date < searchStart) return false;
            if (needle && !operationSearchText.get(transaction.id)?.includes(needle)) return false;
            if (!spendFilter) return true;
            if (transaction.kind !== "expense") return false;
            if (!onCharts && transaction.currency !== currency) return false;
            const id = transaction.categoryId ?? "none";
            return spendFilter === "others" ? donut.otherIds.includes(id) : id === spendFilter;
          });
          if (onCharts || spendFilter) posted.sort(newestOperationsFirst);
          const count = !onCharts && operationsPage.accountId === settled.selectedId ? operationsPage.count : 5;
          return (
            <div className={wideWidgets.includes("operations") ? "lg:col-span-2" : ""} style={{ order: widgetOrder.indexOf("operations") }}>
              <OperationsCard
                title={t("operationsTitle")}
                seeAll={t(opsTab === "posted" ? "seeAllOperations" : "seeAllScheduledExpenses")}
                postedLabel={t("postedTab")}
                upcomingLabel={t("upcomingTab")}
                emptyPosted={t(needle || searchStart ? "noSearchResults" : "noTransactions")}
                emptyUpcoming={t("scheduledExpensesEmpty")}
                clearFilterLabel={t("clearFilter")}
                filterLabel={spendFilter == null ? null : spendFilter === "others" ? t("otherCategories") : (locale === "fr" ? cardSlices.find((slice) => slice.category.id === spendFilter)?.category.name : categoryDisplayName(cardSlices.find((slice) => slice.category.id === spendFilter)?.category ?? { name: "" })) || t("uncategorized")}
                tab={opsTab}
                onTab={(next) => {
                  setOpsTab(next);
                  if (next === "upcoming") setSpendFilter(null);
                }}
                posted={posted
                  .slice(0, count)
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
                onMorePosted={!onCharts && posted.length > count
                  ? () => setOperationsPage({ accountId: settled.selectedId, count: count + 10 })
                  : undefined}
                search={onCharts ? undefined : {
                  ...operationsSearch,
                  onQueryChange: (query) => startTransition(() => {
                    setOperationsSearch((current) => ({ ...current, query }));
                    setOperationsPage({ accountId: settled.selectedId, count: 5 });
                  }),
                  onSubmit: (query, period) => {
                    setOperationsSearch({ query, period });
                    setOperationsPage({ accountId: settled.selectedId, count: 5 });
                  },
                }}
                upcoming={cardUpcoming.map((charge) => {
                  const category = categories.find((item) => item.id === charge.categoryId);
                  return {
                    ...charge,
                    due: formatDayMonth(charge.due, locale),
                    iconName: category ? `${category.name} ${categoryDisplayName(category)}` : charge.label,
                    color: category?.color ?? "#6D4AFF",
                  };
                })}
                postedHref={onCharts
                  ? `/transactions?month=${cardKey}${spendFilter && spendFilter !== "others" ? `&category=${spendFilter}` : ""}${spendFilter === "others" ? `&categories=${donut.otherIds.join(",")}` : ""}`
                  : undefined}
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
          const recordedSpending = view ? spendByCategory(view.transactions, currency) : byCategory;
          const allowanceHint = (categoryId: string) => {
            const limits = forecastBudgets.filter((budget) => budget.categoryId === categoryId && budget.active
              && budget.month >= `${cardStart.slice(0, 7)}-01` && budget.month <= `${(view?.periodEnd ?? periodEnd).slice(0, 7)}-01`);
            if (!limits.length) return null;
            const allowance = proratedAllowance(limits, { start: cardStart, end: view?.periodEnd ?? periodEnd }).cents;
            const spent = categories.reduce((sum, item) => item.id === categoryId || categoryRoot(item.id, budgetParents) === categoryId
              ? sum + (recordedSpending.get(item.id) ?? 0) : sum, 0);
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
                    {allowanceHint(slice.category.id)}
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
                    {allowanceHint(slice.category.id)}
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
      {!onCharts && showScrollTop && (
        <button
          type="button"
          aria-label={t("scrollToTop")}
          title={t("scrollToTop")}
          onClick={() => {
            const main = mainRef.current;
            if (!main) return;
            keepCollapsed.current = false;
            main.focus({ preventScroll: true });
            const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            main.scrollTo({ top: 0, behavior: reducedMotion ? "instant" : "smooth" });
          }}
          className="absolute bottom-[calc(6.75rem+env(safe-area-inset-bottom))] left-6 z-30 grid size-11 place-items-center rounded-full border border-gray-200 bg-white text-gray-800 shadow-md hover:text-flow-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-primary motion-safe:animate-[scroll-top-in_180ms_ease-out_both] dark:border-white/10 dark:bg-[#262A35] dark:text-white dark:hover:text-[#C4B5FD] lg:bottom-8"
        >
          <ArrowUpIcon aria-hidden="true" className="size-5" />
        </button>
      )}
      <BottomNav />
      {editingTransaction && (
        <CategoryPicker
          categories={categories}
          title={editingTransaction.name || editingTransaction.merchant}
          label={editingTransaction.fullLabel}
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
            aria-label={t(bookedForBalanceCorrection ? "bankSetupBalanceTitle" : "balanceTitle")}
            className="my-auto max-h-full w-full max-w-md overflow-y-auto rounded-3xl bg-white p-4 dark:bg-[#18191E]"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              void (async () => {
                setSavingBalance(true);
                try {
                  const cents = parseOpeningInput(balanceDraft);
                  const editedMonth = balanceMonth || monthKey;
                  const record = openingRecords.get(editedMonth);
                  const saved = record?.amountCents;
                  const bankBalanceCents = record?.bankBalanceCents;
                  if (bookedForBalanceCorrection && (cents === null || !Number.isSafeInteger(cents))) {
                    showError(t("amountError"));
                    return;
                  }
                  const amountCents = cents == null ? null
                    : bookedForBalanceCorrection ? openingFromBankBalance(cents, bookedForBalanceCorrection)
                    : bankBalanceCents != null && saved != null ? cents + (saved - bankBalanceCents) : cents;
                  const nextBankBalance = bookedForBalanceCorrection || bankBalanceCents != null ? cents : null;
                  const scoped = record?.accountKey === balanceAccountKey;
                  const writeKey = !useSharedSettings || scoped ? balanceAccountKey : "";
                  const deleteKeys = useSharedSettings ? ["", balanceAccountKey] : [balanceAccountKey];
                  if (amountCents == null) {
                    if (saved != null) await deleteMonthOpening(user.id, editedMonth, deleteKeys);
                  } else if ((bookedForBalanceCorrection && nextBankBalance !== bankBalanceCents)
                    || (amountCents !== saved && !(saved == null && amountCents === balanceBaseline))) {
                    await saveMonthOpening(user.id, editedMonth, amountCents, writeKey, nextBankBalance ?? undefined);
                  } else {
                    setBalanceOpen(false);
                    return;
                  }
                  setOpenings((current) => {
                    const keys = amountCents == null ? deleteKeys : [writeKey];
                    const next = current.filter((row) => row.month !== editedMonth || !keys.includes(row.accountKey ?? ""));
                    if (amountCents != null) next.push({ month: editedMonth, amountCents, accountKey: writeKey, bankBalanceCents: nextBankBalance });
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
            <p className="text-sm font-semibold text-gray-900 dark:text-white">
              {t(bookedForBalanceCorrection ? "bankSetupBalanceTitle" : openingRecords.get(balanceMonth)?.bankBalanceCents != null ? "importedBankBalance" : "balanceTitle")}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {t(bookedForBalanceCorrection ? "reconcileBankBalanceHint" : openingRecords.get(balanceMonth)?.bankBalanceCents != null
                ? "importedBankBalanceHint" : monthStart === "salary" ? "balanceHintSalary" : "balanceHintCalendar")}
            </p>
            <div className="mt-3 flex gap-2">
              <input
                autoFocus
                inputMode="decimal"
                aria-label={t(bookedForBalanceCorrection ? "bankSetupBalanceTitle" : "balanceTitle")}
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

