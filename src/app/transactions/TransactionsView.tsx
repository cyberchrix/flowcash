"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { AdjustmentsHorizontalIcon, ChevronDownIcon, EllipsisVerticalIcon, MagnifyingGlassIcon, TrashIcon } from "@heroicons/react/24/outline";
import { Header } from "@/components/Header";
import { PageLoadingScreen } from "@/components/LoadingScreen";
import { HistorySkeleton } from "@/components/finance/FinanceSkeleton";
import { CategoryIcon } from "@/components/finance/categoryIcon";
import { AccountSelect } from "@/components/finance/AccountSelect";
import { LoadMoreOperations } from "@/components/finance/LoadMoreOperations";
import { ScrollTopButton, SCROLL_TOP_THRESHOLD } from "@/components/finance/ScrollTopButton";
import { useLocale } from "@/contexts/LocaleContext";
import { formatMoney, formatMonthLabel, formatTransactionDate, Locale } from "@/lib/i18n/messages";
import { discreetAmounts, HIDDEN_AMOUNT } from "@/lib/discreet";
import { useDiscreet } from "@/hooks/useDiscreet";
import { useAccountChoice } from "@/hooks/useAccountChoice";
import { BANK_SETUP_PATH, needsBankSetup } from "@/lib/bankSetup";
import { completeBankSetup } from "@/lib/supabase/bankSetup";
import { useAuth } from "@/hooks/useAuth";
import { isGuestUser } from "@/lib/guest/session";
import { accountChoiceKey, accountKey, accountName, collectAccounts, openingApplies, rememberAccounts, settleAccounts } from "@/lib/finance/accounts";
import { importedBankOpening, openingAccountKey, parseOpeningInput } from "@/lib/finance/openingBalance";
import { formatISODate } from "@/lib/finance/period";
import { saveMonthOpening } from "@/lib/supabase/openings";
import { invalidateBudgetCache } from "@/lib/finance/budgetCache";
import { useToast } from "@/contexts/ToastContext";
import { getCategories } from "@/lib/supabase/categories";
import { restoreFixedDebits } from "@/lib/supabase/expenses";
import {
  applyBankCategories,
  countFingerprints,
  getCategorizationRules,
  deleteKeywordRule,
  ensureTransactionSync,
  countUncategorizedTransactions,
  getTransactions,
  clearTransactionHistory,
  saveBankImport,
  changeKeywordRuleCategory,
  SavedTransactionInput,
  TransactionListItem,
  updateTransactionCategory,
} from "@/lib/supabase/transactions";
import { categorizeTransaction } from "@/lib/transactions/categorize";
import { takePendingImport } from "@/lib/transactions/pendingImport";
import { categorizeWithModel } from "@/lib/transactions/categorizeWithModel";
import { bankCategoryPath, incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { MonthStart, monthPeriodBounds, monthStartForRule, paydayByFundedMonth, transactionMonth, type PaydayRule } from "@/lib/finance/salaryPeriod";
import { accountPaydayRule, accountPaydayRules } from "@/lib/finance/accountPayday";
import { readAssistantEvidence } from "@/lib/finance/assistantSource";
import { loadMonthStart } from "@/lib/supabase/settings";
import { localizedCategoryName, categoryDisplayName } from "@/lib/transactions/categoryNames";
import { CategoryPicker, PickerCategory } from "@/components/transactions/CategoryPicker";
import { UpcomingPeriod } from "@/components/finance/UpcomingPeriod";
import { normalizeSearchText } from "@/lib/transactions/normalize";
import { operationMatchesSearch, readOperationSearch, searchAmountCents, searchCategoryIds } from "@/lib/transactions/operationSearch";
import { displayMerchant } from "@/lib/transactions/suggestCategory";
import { fingerprint, markDuplicates, markSameOperations, operationMatchKey } from "@/lib/transactions/duplicates";
import { decodeCsvBytes, parseCsv } from "@/lib/transactions/parseCsv";
import { parseXlsx } from "@/lib/transactions/parseXlsx";
import { TransactionKind } from "@/lib/transactions/types";

type CategoryOption = PickerCategory;

type PreviewRow = SavedTransactionInput & {
  id: string;
};

const UNCATEGORIZED = "uncategorized";
const OPERATIONS_PAGE_SIZE = 20;

type TransactionsCache = {
  userId: string;
  synthesisScope: boolean;
  from: string;
  to: string;
  transactions: TransactionListItem[];
  categories: CategoryOption[];
  rules: { pattern: string; categoryName: string; amountCents: number | null }[];
  uncategorizedCount: number;
};

let transactionsCache: TransactionsCache | null = null;

function cachedTransactions(userId: string, from: string, to: string, synthesisScope: boolean) {
  if (!transactionsCache) return null;
  if (transactionsCache.userId !== userId || transactionsCache.from !== from || transactionsCache.to !== to || transactionsCache.synthesisScope !== synthesisScope) return null;
  return transactionsCache;
}

function orderedPeriod(from: string, to: string) {
  if (from && to && from > to) return { from: to, to: from };
  return { from, to };
}

function shiftMonthKey(month: string, delta: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

const KIND_LABEL: Record<TransactionKind, string> = {
  expense: "Expense",
  income: "Income",
  transfer: "Transfer",
};

function inFundedPeriod(
  rows: TransactionListItem[],
  categories: { id: string; name: string; parent_id: string | null }[],
  from: string,
  to: string,
  monthStart: MonthStart,
  synthesisScope: boolean,
  rules: ReadonlyMap<string, PaydayRule>,
) {
  const salaryIds = incomeCategoryIds(categories.map((category) => ({ id: category.id, name: category.name, parentId: category.parent_id })));
  const accountOf = (row: TransactionListItem) => {
    const id = accountKey(row.account_number, row.account_label);
    return synthesisScope || rules.has(id) ? id : "";
  };
  const byAccount = new Map<string, TransactionListItem[]>();
  for (const row of rows) {
    const account = accountOf(row);
    const entries = byAccount.get(account) ?? [];
    entries.push(row);
    byAccount.set(account, entries);
  }
  const paydays = new Map([...byAccount].map(([account, entries]) => [account, paydayByFundedMonth(entries.map((row) => ({
    date: row.transaction_date,
    kind: row.kind,
    merchant: synthesisScope ? row.normalized_merchant : `${row.normalized_merchant} ${row.full_label}`,
    categoryId: row.category_id,
  })), salaryIds, rules.get(account))]));
  const noPaydays = new Map<string, string>();
  return rows.filter((row) => {
    const account = accountOf(row);
    const rule = rules.get(account);
    const key = transactionMonth(row.transaction_date, paydays.get(account) ?? noPaydays, monthStartForRule(monthStart, rule), rule);
    if (from && key < from) return false;
    if (to && key > to) return false;
    return true;
  });
}

function signedMoney(cents: number, locale: Locale, currency = "EUR") {
  if (discreetAmounts()) return HIDDEN_AMOUNT;
  const text = currency === "EUR" ? formatMoney(Math.abs(cents), locale)
    : new Intl.NumberFormat(locale, { style: "currency", currency }).format(Math.abs(cents) / 100);
  if (cents > 0) return `+${text}`;
  if (cents < 0) return `−${text}`;
  return text;
}

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function TransactionsView() {
  const { user, loading: authLoading } = useAuth();
  const { locale, t } = useLocale();
  useDiscreet();
  const { showSuccess, showError, showInfo } = useToast();
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [transactions, setTransactions] = useState<TransactionListItem[]>([]);
  const searchParams = useSearchParams();
  const setupImport = searchParams.get("setup") === "import" && Boolean(user && needsBankSetup(user));
  const evidenceKey = searchParams.get("assistant") ?? "";
  const searchRequested = !evidenceKey && !setupImport && searchParams.get("search") === "1";
  const userId = user?.id;
  const advancedSearch = useMemo(() => searchRequested && userId ? readOperationSearch(userId) : null, [searchRequested, userId]);
  const evidence = useMemo(() => user && evidenceKey ? readAssistantEvidence(user.id, evidenceKey) : null, [user, evidenceKey]);
  const evidenceIds = useMemo(() => new Set(evidence?.ids), [evidence]);
  const queryParam = searchParams.get("q") ?? "";
  const monthParam = searchParams.get("month") ?? "";
  const fromParam = searchParams.get("from") ?? "";
  const toParam = searchParams.get("to") ?? "";
  const categoryParam = searchParams.get("category") ?? "";
  const categoriesParam = searchParams.get("categories") ?? "";
  const synthesisScope = searchParams.get("source") === "synthesis" && !queryParam;
  const initialFrom = queryParam ? "" : (fromParam || monthParam);
  const initialTo = queryParam ? "" : (toParam || monthParam);
  const [periodFrom, setPeriodFrom] = useState(initialFrom);
  const [periodTo, setPeriodTo] = useState(initialTo);
  const [categoryIds, setCategoryIds] = useState<string[]>(() => queryParam ? [] : [...new Set([
    ...(categoryParam ? [categoryParam] : []),
    ...categoriesParam.split(",").filter(Boolean),
  ])]);
  const [categoryQuery, setCategoryQuery] = useState("");
  const [openBound, setOpenBound] = useState<"from" | "to" | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [openingDraft, setOpeningDraft] = useState("");
  const [openingError, setOpeningError] = useState(false);
  const [openingAccountId, setOpeningAccountId] = useState("");
  const [savedImport, setSavedImport] = useState<{ importedCount: number; duplicateCount: number } | null>(null);
  const importAccounts = useMemo(() => collectAccounts((preview ?? []).map((row) => ({
    accountId: accountKey(row.accountNumber, row.accountLabel),
    accountName: accountName(row.accountNumber, row.accountLabel),
    date: row.transactionDate,
  }))), [preview]);
  const importAccount = importAccounts.find((account) => account.id === openingAccountId) ?? importAccounts[0];
  const [filename, setFilename] = useState("");
  const [skippedRows, setSkippedRows] = useState<string[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [rules, setRules] = useState<{ pattern: string; categoryName: string; amountCents: number | null }[]>([]);
  const [keywordsOpen, setKeywordsOpen] = useState(false);
  const [keywordFormOpen, setKeywordFormOpen] = useState(false);
  const [query, setQuery] = useState(queryParam);
  const [assistantSearch, setAssistantSearch] = useState<{ key: string; value: string } | null>(null);
  const initialAssistantQuery = evidence?.merchantQuery ?? "";
  const searchValue = evidenceKey
    ? assistantSearch?.key === evidenceKey ? assistantSearch.value : initialAssistantQuery
    : query;
  // The assistant's operation IDs already represent the initial search.
  const manualQuery = evidenceKey && searchValue === initialAssistantQuery ? "" : searchValue;
  const appliedQuery = useRef(queryParam);
  const [uncategorizedCount, setUncategorizedCount] = useState(0);
  const [editing, setEditing] = useState<TransactionListItem | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bankBusy, setBankBusy] = useState(false);
  const bankAnnouncement = useRef<string | null>(null);
  const [importHint, setImportHint] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const loadId = useRef(0);

  useLayoutEffect(() => {
    if (!user || evidenceKey || advancedSearch) return;
    const cached = cachedTransactions(user.id, periodFrom, periodTo, synthesisScope);
    if (!cached) return;
    setCategories(cached.categories);
    setTransactions(cached.transactions);
    setUncategorizedCount(cached.uncategorizedCount);
    setRules(cached.rules);
    setLoading(false);
  }, [user, periodFrom, periodTo, synthesisScope, evidenceKey, advancedSearch]);

  useEffect(() => {
    if (!authLoading && !user) router.push("/auth");
  }, [user, authLoading, router]);

  useEffect(() => {
    if (window.localStorage.getItem("availo.import-hint") === "done") return;
    setImportHint(true);
  }, []);

  const dismissImportHint = () => {
    window.localStorage.setItem("availo.import-hint", "done");
    setImportHint(false);
  };

  const load = async (options?: { silent?: boolean }) => {
    if (!user) return;
    const id = ++loadId.current;
    const cached = evidenceKey || advancedSearch ? null : cachedTransactions(user.id, periodFrom, periodTo, synthesisScope);
    if (!options?.silent && !cached && transactions.length === 0) setLoading(true);
    try {
      const monthStart = await loadMonthStart(user.id);
      const paydayRules = accountPaydayRules(user.id);
      const customSalary = [...paydayRules.values()].find((rule) => rule.kind !== "calendar");
      const fetchMonthStart = customSalary ? "salary" : monthStart;
      const period = orderedPeriod(periodFrom, periodTo);
      const bounds = period.from || period.to
        ? {
            start: period.from
              ? synthesisScope && fetchMonthStart === "salary" ? "2000-01-01" : monthPeriodBounds(period.from, fetchMonthStart, customSalary).start
              : undefined,
            end: period.to ? monthPeriodBounds(period.to, fetchMonthStart, customSalary).end : undefined,
          }
        : null;
      const transactionFilters = advancedSearch
        ? { start: advancedSearch.start || undefined, end: advancedSearch.end || undefined }
        : evidence ? { start: evidence.start, end: evidence.end } : bounds ? { start: bounds.start, end: bounds.end } : {};
      const [categoryRows, transactionRows, ruleRows, missingCategory] = await Promise.all([
        getCategories(user.id),
        evidenceKey && !evidence ? Promise.resolve([]) : getTransactions(user.id, transactionFilters),
        getCategorizationRules(user.id),
        countUncategorizedTransactions(user.id),
      ]);
      if (id !== loadId.current) return;
      const categoriesNext = categoryRows.map((category) => ({
        id: category.id,
        name: category.name,
        nameEn: category.name_en ?? null,
        nameFr: category.name_fr ?? null,
        color: category.color,
        parentId: category.parent_id ?? null,
      }));
      const transactionsNext = !evidenceKey && !advancedSearch && (period.from || period.to) ? inFundedPeriod(transactionRows, categoryRows, period.from, period.to, monthStart, synthesisScope, paydayRules) : transactionRows;
      const rulesNext = ruleRows.map((rule) => ({
        pattern: rule.pattern,
        categoryName: rule.categoryName,
        amountCents: rule.amountCents,
      }));
      setCategories(categoriesNext);
      setTransactions(transactionsNext);
      setUncategorizedCount(missingCategory);
      setRules(rulesNext);
      if (!evidenceKey && !advancedSearch) transactionsCache = {
        userId: user.id,
        synthesisScope,
        from: period.from,
        to: period.to,
        transactions: transactionsNext,
        categories: categoriesNext,
        rules: rulesNext,
        uncategorizedCount: missingCategory,
      };
      setLoading(false);
      if (evidenceKey || setupImport) return;
      const synced = await ensureTransactionSync(user);
      const model = await categorizeWithModel();
      if (id !== loadId.current) return;
      if (!options?.silent && model.updated > 0) {
        showSuccess(`${model.updated} transaction${model.updated === 1 ? "" : "s"} categorized`);
      }
      if (model.updated + synced > 0) {
        const [freshRows, freshMissing] = await Promise.all([
          getTransactions(user.id, transactionFilters),
          countUncategorizedTransactions(user.id),
        ]);
        if (id !== loadId.current) return;
        const freshTransactions = !advancedSearch && (period.from || period.to) ? inFundedPeriod(freshRows, categoryRows, period.from, period.to, monthStart, synthesisScope, paydayRules) : freshRows;
        setTransactions(freshTransactions);
        setUncategorizedCount(freshMissing);
        if (!advancedSearch && transactionsCache && transactionsCache.userId === user.id && transactionsCache.from === period.from && transactionsCache.to === period.to && transactionsCache.synthesisScope === synthesisScope) {
          transactionsCache = { ...transactionsCache, transactions: freshTransactions, uncategorizedCount: freshMissing };
        }
      }
    } catch (error) {
      console.error(error);
      if (id === loadId.current) showError(error instanceof Error ? error.message : "Error loading transactions");
    } finally {
      if (id === loadId.current) setLoading(false);
    }
  };

  useEffect(() => {
    const bridge = searchParams.get("bridge");
    const linxo = searchParams.get("linxo");
    const result = linxo ?? bridge;
    if (result === null) {
      bankAnnouncement.current = null;
      return;
    }
    const provider = linxo === null ? "bridge" : "linxo";
    const key = `${provider}:${result}`;
    if (bankAnnouncement.current === key) return;
    bankAnnouncement.current = key;
    const count = Number(result);
    if (result === "error") showError(t("linxoFailed"));
    else showSuccess(Number.isFinite(count) && count > 0 ? t("bridgeImported", { count }) : t("bridgeNone"));
    const params = new URLSearchParams(searchParams.toString());
    params.delete(provider);
    router.replace(`/transactions${params.size ? `?${params}` : ""}`);
  }, [searchParams, router, showError, showSuccess, t]);

  const connectBank = async (provider: "bridge" | "linxo") => {
    setMenuOpen(false);
    if (!user || isGuestUser(user.id)) {
      showError(t("bridgeGuest"));
      return;
    }
    setBankBusy(true);
    try {
      const response = await fetch(`/api/${provider}/connect`, {
        method: "POST",
        headers: provider === "linxo" ? { "Content-Type": "application/json" } : undefined,
        body: provider === "linxo" ? JSON.stringify({ locale }) : undefined,
      });
      if (provider === "linxo" && !response.ok) throw new Error(t("linxoFailed"));
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || t("bridgeFailed"));
      window.location.assign(body.url);
    } catch (error) {
      showError(error instanceof Error ? error.message : t("bridgeFailed"));
      setBankBusy(false);
    }
  };

  const refreshBank = async (provider: "bridge" | "linxo") => {
    setMenuOpen(false);
    if (!user || isGuestUser(user.id)) {
      showError(t("bridgeGuest"));
      return;
    }
    setBankBusy(true);
    showSuccess(t("bridgeReading"));
    try {
      const response = await fetch(`/api/${provider}/sync`, { method: "POST" });
      if (provider === "linxo" && !response.ok) {
        throw new Error(t(response.status === 409 ? "linxoNotConnected" : "linxoFailed"));
      }
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || t("bridgeFailed"));
      const count = Number(body.imported ?? 0);
      showSuccess(count > 0 ? t("bridgeImported", { count }) : t("bridgeNone"));
      await load();
    } catch (error) {
      showError(error instanceof Error ? error.message : t("bridgeFailed"));
    } finally {
      setBankBusy(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, periodFrom, periodTo, synthesisScope, evidenceKey, evidence, advancedSearch]);

  useEffect(() => {
    if (queryParam === appliedQuery.current) return;
    appliedQuery.current = queryParam;
    if (!queryParam) return;
    setQuery(queryParam);
    setPeriodFrom("");
    setPeriodTo("");
  }, [queryParam]);

  const filterKey = `${monthParam}|${fromParam}|${toParam}|${categoryParam}|${categoriesParam}|${evidenceKey}`;
  const appliedFilter = useRef(filterKey);
  useEffect(() => {
    if (queryParam || appliedFilter.current === filterKey) return;
    appliedFilter.current = filterKey;
    if (!monthParam && !fromParam && !toParam && !categoryParam && !categoriesParam) return;
    setPeriodFrom(fromParam || monthParam);
    setPeriodTo(toParam || monthParam);
    const ids = [...new Set([...(categoryParam ? [categoryParam] : []), ...categoriesParam.split(",").filter(Boolean)])];
    if (ids.length > 0 || evidenceKey) setCategoryIds(ids);
  }, [categoriesParam, categoryParam, evidenceKey, filterKey, fromParam, monthParam, queryParam, toParam]);
  const ledgerTab = !evidenceKey && !advancedSearch && searchParams.get("tab") === "upcoming" ? "upcoming" : "posted";
  const { selectedId, defaultId, selectAccount, ensureChoice } = useAccountChoice();
  const accounts = useMemo(() => rememberAccounts(user?.id ?? "", collectAccounts(transactions.map((transaction) => ({
    accountId: accountKey(transaction.account_number, transaction.account_label),
    accountName: accountName(transaction.account_number, transaction.account_label),
    date: transaction.transaction_date,
  })))), [transactions, user?.id]);
  const settled = useMemo(() => settleAccounts(accounts, selectedId, defaultId), [accounts, selectedId, defaultId]);
  useEffect(() => {
    if (!evidenceKey && !advancedSearch) ensureChoice(accounts);
  }, [accounts, ensureChoice, evidenceKey, advancedSearch]);
  const visibleTransactions = useMemo(() => {
    if (advancedSearch) {
      const byId = new Map(categories.map((category) => [category.id, category]));
      const { amount } = advancedSearch;
      const exact = searchAmountCents(amount.exact);
      const filters = {
        ...advancedSearch,
        query: normalizeSearchText(advancedSearch.query),
        categories: searchCategoryIds(advancedSearch.categoryId, categories),
        direction: amount.direction,
        min: exact ?? searchAmountCents(amount.min),
        max: exact ?? searchAmountCents(amount.max),
      };
      return transactions.filter((row) => {
        const cents = Number(row.amount_cents);
        const value = (Math.abs(cents) / 100).toFixed(2);
        const category = row.category_id ? byId.get(row.category_id) : undefined;
        return operationMatchesSearch({
          date: row.transaction_date,
          amountCents: cents,
          accountId: accountKey(row.account_number, row.account_label),
          categoryId: row.category_id,
          text: normalizeSearchText([
            row.full_label, row.operation_label, row.normalized_merchant, row.bank_category, row.categories?.name,
            category && localizedCategoryName(category, "fr"), category && localizedCategoryName(category, "en"),
            value, value.replace(".", ","),
          ].join(" ")),
        }, filters);
      });
    }
    const scoped = accounts.length > 1 && settled.selectedId
      ? transactions.filter((transaction) => accountKey(transaction.account_number, transaction.account_label) === settled.selectedId)
      : transactions;
    const selectedCategories = new Set(synthesisScope ? categoryIds : categories.filter((category) => categoryIds.includes(category.id) || (category.parentId != null && categoryIds.includes(category.parentId))).map((category) => category.id));
    const grouped = evidenceKey
      ? transactions.filter((transaction) => evidenceIds.has(transaction.id))
      : categoryIds.length === 0 ? scoped : scoped.filter((transaction) => {
      if (synthesisScope && (transaction.kind !== "expense" || (transaction.currency || "EUR") !== "EUR")) return false;
      if (!transaction.category_id) return categoryIds.includes(UNCATEGORIZED);
      return selectedCategories.has(transaction.category_id);
    });
    const needle = fold(manualQuery.trim());
    if (!needle) return grouped;
    return grouped.filter((transaction) => {
      const amount = (Math.abs(Number(transaction.amount_cents)) / 100).toFixed(2);
      const haystack = fold([
        transaction.full_label,
        transaction.operation_label ?? "",
        transaction.normalized_merchant,
        transaction.bank_category ?? "",
        transaction.categories?.name ?? "",
        amount,
        amount.replace(".", ","),
      ].join(" "));
      return haystack.includes(needle);
    });
  }, [accounts.length, advancedSearch, categories, categoryIds, evidenceIds, evidenceKey, manualQuery, settled.selectedId, synthesisScope, transactions]);

  const displayedTotals = useMemo(() => {
    let incoming = 0;
    let outgoing = 0;
    for (const transaction of visibleTransactions) {
      const cents = Number(transaction.amount_cents);
      if (cents > 0) incoming += cents;
      else if (cents < 0) outgoing += cents;
    }
    return { incoming, outgoing, net: incoming + outgoing };
  }, [visibleTransactions]);

  const paginationScope = JSON.stringify([userId, historyRevision, periodFrom, periodTo, categoryIds, evidenceKey, manualQuery, settled.selectedId, synthesisScope, advancedSearch]);
  const [pagination, setPagination] = useState({ scope: paginationScope, limit: OPERATIONS_PAGE_SIZE });
  const pageLimit = pagination.scope === paginationScope ? pagination.limit : OPERATIONS_PAGE_SIZE;
  if (pagination.scope !== paginationScope) setPagination({ scope: paginationScope, limit: OPERATIONS_PAGE_SIZE });

  const sortedTransactions = useMemo(() => (
    [...visibleTransactions].sort((a, b) => {
      if (a.transaction_date !== b.transaction_date) return a.transaction_date < b.transaction_date ? 1 : -1;
      return b.created_at.localeCompare(a.created_at);
    })
  ), [visibleTransactions]);
  const groupedTransactions = useMemo(() => {
    const groups: { date: string; rows: TransactionListItem[] }[] = [];
    for (const transaction of sortedTransactions.slice(0, pageLimit)) {
      const last = groups[groups.length - 1];
      if (!last || last.date !== transaction.transaction_date) groups.push({ date: transaction.transaction_date, rows: [transaction] });
      else last.rows.push(transaction);
    }
    return groups;
  }, [sortedTransactions, pageLimit]);

  const categoryNames = [...new Set(categories.map((category) => category.name))];

  const handleFile = async (file: File) => {
    if (!user) return;
    setReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const isWorkbook = file.name.toLowerCase().endsWith(".xlsx") || (bytes[0] === 0x50 && bytes[1] === 0x4b);
      const parsed = isWorkbook ? parseXlsx(bytes) : parseCsv(decodeCsvBytes(bytes));
      if (!parsed.rows.length) {
        showError(t("bankSetupEmptyFile"));
        return;
      }
      setSkippedRows(parsed.skipped);
      const rules = await getCategorizationRules(user.id);
      const categorized = parsed.rows.map((row) => {
        const result = categorizeTransaction(
          row.fullLabel,
          row.amountCents,
          rules,
          [row.bankCategory, row.bankSubcategory].filter(Boolean).join(" ")
        );
        return {
          ...row,
          ...result,
        };
      });
      const counts = await countFingerprints(
        user.id,
        categorized.map((row) => fingerprint(row))
      );
      const existing = await getTransactions(user.id, {});
      const operationCounts = new Map<string, number>();
      for (const saved of existing) {
        const key = operationMatchKey({
          transactionDate: saved.transaction_date,
          amountCents: Number(saved.amount_cents),
          accountNumber: saved.account_number,
          accountLabel: saved.account_label,
        });
        operationCounts.set(key, (operationCounts.get(key) ?? 0) + 1);
      }
      const marked = markSameOperations(markDuplicates(categorized, counts), operationCounts);
      setFilename(file.name);
      setOpeningDraft("");
      setOpeningError(false);
      setOpeningAccountId("");
      setSavedImport(null);
      setPreviewOpen(false);
      setPreview(
        marked.map((row, index) => ({
          ...row,
          id: `${row.fingerprint}-${index}`,
        }))
      );
    } catch (error) {
      console.error(error);
      showError(error instanceof Error ? error.message : "Could not read this CSV");
    } finally {
      setReading(false);
    }
  };

  const importFile = useRef(handleFile);
  importFile.current = handleFile;
  useEffect(() => {
    const run = () => {
      if (!user) return;
      const file = takePendingImport();
      if (file) void importFile.current(file);
    };
    run();
    window.addEventListener("availo-import", run);
    return () => window.removeEventListener("availo-import", run);
  }, [user]);

  const updatePreview = (id: string, categoryName: string) => {
    setPreview((current) =>
      current?.map((row) =>
        row.id === id
          ? {
              ...row,
              categoryName: categoryName || null,
          needsReview: categoryName ? false : row.needsReview,
            }
          : row
      ) ?? null
    );
  };

  const confirmImport = async () => {
    if (!user || !preview || !importAccount || saving) return;
    let bankBalanceCents: number | null = null;
    try {
      bankBalanceCents = parseOpeningInput(openingDraft);
    } catch {
      // The localized validation below also handles empty and oversized amounts.
    }
    if (bankBalanceCents === null || !Number.isSafeInteger(bankBalanceCents)) {
      setOpeningError(true);
      return;
    }
    setSaving(true);
    try {
      const result = savedImport ?? (preview.every(({ duplicate }) => duplicate)
        ? { importedCount: 0, duplicateCount: preview.length }
        : await saveBankImport(user.id, filename, preview));
      // Keep a successful import retryable if the balance or profile write fails.
      setSavedImport(result);
      await applyBankCategories(user.id);
      const [rows, savedCategories, savedMonthStart] = await Promise.all([
        getTransactions(user.id, {}),
        getCategories(user.id),
        loadMonthStart(user.id),
      ]);
      const restored = await restoreFixedDebits(user.id, rows, setupImport ? importAccount.id : undefined).catch(() => null);
      if (restored === null) showError(t("restoreFixedDebitsError"));
      else if (restored) showSuccess(t("restoreFixedDebitsSaved", { count: restored }));
      else showInfo(t("restoreFixedDebitsNone"));
      const accountRows = rows.filter((row) => accountKey(row.account_number, row.account_label) === importAccount.id);
      if (!accountRows.length) throw new Error(t("bankSetupBalanceError"));
      const rule = accountPaydayRule(user.id, importAccount.id);
      const salaryIds = incomeCategoryIds(savedCategories.map((row) => ({ id: row.id, name: row.name, parentId: row.parent_id })));
      const opening = importedBankOpening(
        bankBalanceCents,
        formatISODate(new Date()),
        accountRows.map((row) => ({
          id: row.id,
          date: row.transaction_date,
          amountCents: Number(row.amount_cents),
          currency: row.currency || "EUR",
          kind: row.kind,
          categoryId: row.category_id,
          merchant: row.normalized_merchant,
        })),
        salaryIds,
        "EUR",
        monthStartForRule(savedMonthStart, rule),
        rule,
      );
      await saveMonthOpening(user.id, opening.month, opening.amountCents,
        setupImport ? "" : openingAccountKey(importAccount.id), bankBalanceCents);
      invalidateBudgetCache();
      if (setupImport) {
        localStorage.setItem(accountChoiceKey(user.id, "default"), importAccount.id);
        localStorage.setItem(accountChoiceKey(user.id, "selected"), importAccount.id);
        await completeBankSetup();
        if (result.importedCount > 0) showSuccess(t("bridgeImported", { count: result.importedCount }));
        router.replace("/");
        return;
      }
      setPreview(null);
      const hadMonth = Boolean(periodFrom || periodTo || searchParams.get("month"));
      setPeriodFrom("");
      setPeriodTo("");
      if (searchParams.get("month")) {
        const params = new URLSearchParams(searchParams.toString());
        params.delete("month");
        router.replace(params.size ? `/transactions?${params}` : "/transactions");
      }
      if (!hadMonth) await load({ silent: true });
      dismissImportHint();
      showSuccess(t("bankImportBalanceSaved", { count: result.importedCount, duplicates: result.duplicateCount }), 5000);
    } catch (error) {
      console.error(error);
      showError(error instanceof Error ? error.message : "Import failed");
    } finally {
      setSaving(false);
    }
  };

  const clearTransactions = async () => {
    if (!user || clearing || saving || reading) return;
    setClearing(true);
    try {
      const { transactions: removed, scheduledBills } = await clearTransactionHistory(user.id);
      loadId.current += 1;
      transactionsCache = null;
      setTransactions([]);
      setUncategorizedCount(0);
      setLoading(false);
      setPreview(null);
      setSavedImport(null);
      setHistoryRevision((revision) => revision + 1);
      setConfirmClear(false);
      showSuccess(t("clearHistoryDone", { transactions: removed, bills: scheduledBills }));
    } catch {
      await load({ silent: true });
      setHistoryRevision((revision) => revision + 1);
      showError(t("clearHistoryError"));
    } finally {
      setClearing(false);
    }
  };

  const removeKeyword = async (pattern: string, amountCents: number | null) => {
    if (!user) return;
    try {
      await deleteKeywordRule(user.id, pattern, amountCents);
      await load();
    } catch (error) {
      showError(error instanceof Error ? error.message : "Could not delete this keyword");
    }
  };

  const changeKeywordCategory = async (pattern: string, categoryName: string, amountCents: number | null) => {
    if (!user || !categoryName) return;
    const current = rules.find((rule) => rule.pattern === pattern && rule.amountCents === amountCents)?.categoryName;
    if (current === categoryName) return;
    try {
      await changeKeywordRuleCategory(user.id, pattern, categoryName, amountCents);
      showSuccess(`${pattern} is now categorized as ${categoryName}`);
      await load();
    } catch (error) {
      showError(error instanceof Error ? error.message : "Could not update this keyword");
    }
  };

  const saveCategory = async (nextCategoryId: string, keywords: readonly string[]) => {
    if (!user || !editing || savingCategory) return;
    setSavingCategory(true);
    try {
      const { pattern, updated } = await updateTransactionCategory(user.id, editing.id, nextCategoryId, keywords);
      showSuccess(t(updated > 1 ? "transactionCategoryMatchesUpdated" : pattern ? "transactionCategoryAndRuleSaved" : "transactionCategorySaved", { count: updated }));
      setEditing(null);
      await load();
    } catch (error) {
      showError(error instanceof Error ? error.message : "Could not update the category");
    } finally {
      setSavingCategory(false);
    }
  };

  if (authLoading || loading) {
    return setupImport ? <PageLoadingScreen /> : <HistorySkeleton searchResults={Boolean(advancedSearch)} />;
  }

  if (!user) return null;

  const newRows = preview?.filter((row) => !row.duplicate) ?? [];
  const period = orderedPeriod(periodFrom, periodTo);
  const periodActive = Boolean(period.from || period.to);
  const periodText = !periodActive
    ? t("allDates")
    : period.from && period.to && period.from !== period.to
      ? `${formatMonthLabel(period.from, locale)} – ${formatMonthLabel(period.to, locale)}`
      : formatMonthLabel(period.from || period.to, locale);
  const categoryLabel = (id: string) => {
    if (id === UNCATEGORIZED) return t("uncategorized");
    const category = categories.find((item) => item.id === id);
    if (!category) return "";
    return locale === "fr" ? category.name : categoryDisplayName(category);
  };
  const searchAccount = advancedSearch?.accountId ? accounts.find(({ id }) => id === advancedSearch.accountId) : undefined;
  const searchAccountNumber = searchAccount?.id.split("\u0000")[0] ?? "";
  const searchCategory = advancedSearch?.categoryId ? categories.find(({ id }) => id === advancedSearch.categoryId) : undefined;
  const searchSummary = advancedSearch ? [
    searchAccount && (searchAccount.name !== searchAccountNumber ? searchAccount.name : t("accountName")),
    searchCategory && localizedCategoryName(searchCategory, locale),
    [...new Set([advancedSearch.start, advancedSearch.end].filter(Boolean))].map((date) => formatTransactionDate(date, locale)).join(" – "),
    advancedSearch.amount.direction !== "all" && t(advancedSearch.amount.direction === "expense" ? "expenses" : "income"),
    (advancedSearch.amount.exact || advancedSearch.amount.min || advancedSearch.amount.max)
      && (discreetAmounts() ? HIDDEN_AMOUNT : advancedSearch.amount.exact || [advancedSearch.amount.min, advancedSearch.amount.max].filter(Boolean).join(" – ")),
  ].filter(Boolean).join(" · ") : "";
  const searchOutsideAssistant = (from: string, to: string, ids: string[]) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const key of ["assistant", "month", "from", "to", "category", "categories", "q"]) params.delete(key);
    if (from && from === to) params.set("month", from);
    else {
      if (from) params.set("from", from);
      if (to) params.set("to", to);
    }
    if (ids.length === 1) params.set("category", ids[0]);
    else if (ids.length > 1) params.set("categories", ids.join(","));
    router.replace(`/transactions${params.size ? `?${params}` : ""}`, { scroll: false });
  };
  const updateFilters = (from: string, to: string, ids: string[]) => {
    const changed = from !== periodFrom || to !== periodTo || ids.join(",") !== categoryIds.join(",");
    if (!changed) return;
    setPeriodFrom(from);
    setPeriodTo(to);
    setCategoryIds(ids);
    if (evidenceKey) searchOutsideAssistant(from, to, ids);
  };
  const updateQuery = (value: string) => {
    if (!evidenceKey) {
      setQuery(value);
      return;
    }

    setAssistantSearch({ key: evidenceKey, value });
    if (value === "" && searchValue !== "") {
      setQuery("");
      searchOutsideAssistant(periodFrom, periodTo, categoryIds);
    }
  };
  const activeFilters = (periodActive ? 1 : 0) + categoryIds.length;
  const appliedFilters = [
    periodActive ? { key: "period", label: periodText, clear: () => updateFilters("", "", categoryIds) } : null,
    ...categoryIds.map((id) => {
      const label = categoryLabel(id);
      return label ? { key: id, label, clear: () => updateFilters(periodFrom, periodTo, categoryIds.filter((item) => item !== id)) } : null;
    }),
  ].flatMap((filter) => filter ? [filter] : []);
  const now = new Date();
  const todayMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const categoryNeedle = fold(categoryQuery.trim());
  const categoryChoices = categoryNeedle
    ? categories
      .map((category) => ({ id: category.id, name: locale === "fr" ? category.name : categoryDisplayName(category) }))
      .filter((category) => fold(category.name).includes(categoryNeedle))
      .sort((left, right) => left.name.localeCompare(right.name, locale === "fr" ? "fr" : "en"))
    : [];
  const showUncategorized = Boolean(categoryNeedle) && fold(t("uncategorized")).includes(categoryNeedle);
  const toggleCategory = (id: string) => {
    const ids = categoryIds.includes(id) ? categoryIds.filter((item) => item !== id) : [...categoryIds, id];
    updateFilters(periodFrom, periodTo, ids);
  };

  return (
    <div className="relative mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-flowBg px-4 dark:bg-transparent lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none">
      {menuOpen && (
        <button type="button" aria-label={t("close")} className="absolute inset-0 z-30" onClick={() => setMenuOpen(false)} />
      )}
      <Header
        title={t(setupImport ? "bankSetupImport" : "transactions")}
        trailing={!setupImport && (
          <>
            <div className="relative">
              <label className={`relative flex h-9 cursor-pointer items-center rounded-full bg-flow-primary px-4 text-sm font-semibold text-white ${importHint ? "import-pulse" : ""}`}>
                {t("importAction")}
                <input
                  type="file"
                  accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  disabled={reading || saving || clearing}
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) handleFile(file);
                    event.target.value = "";
                  }}
                />
              </label>
              {importHint && (
                <button
                  type="button"
                  onClick={dismissImportHint}
                  className="import-hint absolute right-0 top-[calc(100%+0.7rem)] z-20 w-56 rounded-2xl border border-gray-200 bg-white px-3 py-2.5 text-left text-xs leading-snug text-gray-800 shadow-lg dark:border-white/15 dark:bg-[#323848] dark:text-white"
                >
                  <span className="absolute -top-1.5 right-5 h-3 w-3 rotate-45 border-l border-t border-gray-200 bg-white dark:border-white/15 dark:bg-[#323848]" aria-hidden="true" />
                  <span className="relative">{t("importHint")}</span>
                </button>
              )}
            </div>
            <div className="relative">
              <button
                type="button"
                aria-label={t("moreActions")}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-gray-900 dark:text-white"
              >
                <EllipsisVerticalIcon className="h-5 w-5" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-gray-200 bg-white py-1 shadow-lg dark:border-white/10 dark:bg-[#262A35]">
                  <button
                    type="button"
                    disabled={bankBusy}
                    onClick={() => void connectBank("bridge")}
                    className="block w-full px-4 py-3 text-left text-sm text-gray-900 disabled:opacity-40 dark:text-white"
                  >
                    {t("connectBank")}
                  </button>
                  <button
                    type="button"
                    disabled={bankBusy}
                    onClick={() => void refreshBank("bridge")}
                    className="block w-full px-4 py-3 text-left text-sm text-gray-900 disabled:opacity-40 dark:text-white"
                  >
                    {t("refreshBank")}
                  </button>
                  {process.env.NEXT_PUBLIC_LINXO_SANDBOX === "1" && user && !isGuestUser(user.id) && (
                    <>
                      <button type="button" disabled={bankBusy} onClick={() => void connectBank("linxo")} className="block w-full px-4 py-3 text-left text-sm text-gray-900 disabled:opacity-40 dark:text-white">
                        {t("linxoConnectSandbox")}
                      </button>
                      <button type="button" disabled={bankBusy} onClick={() => void refreshBank("linxo")} className="block w-full px-4 py-3 text-left text-sm text-gray-900 disabled:opacity-40 dark:text-white">
                        {t("linxoImportSandbox")}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    aria-pressed={keywordFormOpen}
                    onClick={() => {
                      setKeywordFormOpen((open) => !open);
                      setMenuOpen(false);
                    }}
                    className="block w-full px-4 py-3 text-left text-sm text-gray-900 dark:text-white"
                  >
                    {t("keywordsAction")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmClear(true);
                    }}
                    disabled={clearing || saving || reading}
                    className="block w-full border-t border-gray-200 px-4 py-3 text-left text-sm text-red-400 disabled:opacity-40 dark:border-white/10"
                  >
                    {t("clearHistory")}
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      />
      <main
        ref={mainRef}
        tabIndex={-1}
        onScroll={(event) => setShowScrollTop(event.currentTarget.scrollTop > SCROLL_TOP_THRESHOLD)}
        className={`min-h-0 flex-1 space-y-3 overflow-y-auto pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:pb-4 ${importHint ? "pt-[calc(var(--availo-header)+4rem)]" : "pt-[var(--availo-header)]"}`}
      >
        {setupImport && (
          <Link href={BANK_SETUP_PATH} className="inline-flex min-h-11 items-center text-sm font-medium text-flow-primary">
            {t("bankSetupBack")}
          </Link>
        )}
        {!setupImport && <>
        {!advancedSearch && !evidenceKey && accounts.length > 1 && (
          <div className="pt-4">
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
        {advancedSearch ? (
          <section className="space-y-3 rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-words font-semibold">{advancedSearch.query || t("operationSearchResults")}</h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">{t("operationSearchResultCount", { count: visibleTransactions.length })}</p>
              </div>
              <Link id="operation-history-search" href="/search?from=%2Ftransactions&resume=1" className="shrink-0 text-sm font-medium text-flow-primary">{t("filters")}</Link>
            </div>
            {searchSummary && <p className="break-words text-sm text-gray-600 dark:text-gray-400">{searchSummary}</p>}
            <Link href="/transactions" replace onNavigate={() => setLoading(true)} className="inline-flex min-h-9 items-center text-sm font-medium text-flow-primary">{t("showAll")}</Link>
          </section>
        ) : (
        <>
        <section className="rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]">
          {evidenceKey ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="font-semibold text-gray-900 dark:text-white">{evidence ? (periodActive ? periodText : t("assistantOperations")) : t("assistantSourceUnavailable")}</p>
              <Link href="/transactions" onClick={() => {
                setPeriodFrom("");
                setPeriodTo("");
                setCategoryIds([]);
                setQuery("");
                setAssistantSearch(null);
              }} className="font-medium text-[#A2185C] dark:text-[#FF74B1]">{t("assistantAllOperations")}</Link>
            </div>
          ) : <p className="text-sm font-semibold text-gray-900 dark:text-white">{periodText}</p>}
          <p className="mt-3 text-sm text-gray-500">{t("netFlow")}</p>
          <p className={`text-[34px] font-bold leading-none tracking-tight tabular-nums ${displayedTotals.net < 0 ? "text-red-400" : "text-[#34D399]"}`}>
            {signedMoney(displayedTotals.net, locale)}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-gray-200 pt-3 dark:border-white/10">
            <div className="flex min-w-0 gap-2">
              <span className="w-1 shrink-0 rounded-full bg-[#34D399]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">{t("income")}</p>
                <p className="text-sm font-semibold tabular-nums text-[#34D399]">{signedMoney(displayedTotals.incoming, locale)}</p>
              </div>
            </div>
            <div className="flex min-w-0 gap-2 border-l border-gray-200 pl-3 dark:border-white/10">
              <span className="w-1 shrink-0 rounded-full bg-red-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">{t("expenses")}</p>
                <p className="text-sm font-semibold tabular-nums text-red-400">{signedMoney(displayedTotals.outgoing, locale)}</p>
              </div>
            </div>
          </div>
        </section>

        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              id="operation-history-search"
              type="search"
              value={searchValue}
              onChange={(event) => updateQuery(event.target.value)}
              placeholder={t("searchTransactions")}
              aria-label={t("searchTransactions")}
              className="w-full rounded-2xl border border-gray-200 bg-white py-3 pl-9 pr-3 text-base text-gray-900 dark:border-white/10 dark:bg-[#17191F] dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            aria-label={activeFilters ? t("activeFilters", { count: activeFilters }) : t("filters")}
            className="flex h-12 shrink-0 items-center gap-1.5 rounded-2xl border border-gray-200 bg-white px-3 text-sm font-medium text-gray-900 dark:border-white/10 dark:bg-[#17191F] dark:text-white"
          >
            <AdjustmentsHorizontalIcon className="h-4 w-4 text-flow-primary" />
            {t("filters")}
            {activeFilters > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-flow-primary px-1 text-[11px] font-semibold text-white">{activeFilters}</span>
            )}
          </button>
        </div>
        {appliedFilters.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {appliedFilters.map((filter) => (
              <span key={filter.key} className="inline-flex max-w-full items-center gap-1 rounded-full bg-flow-primary/15 py-1 pl-3 pr-1 text-sm text-gray-900 dark:text-white">
                <span className="truncate">{filter.label}</span>
                <button
                  type="button"
                  onClick={filter.clear}
                  aria-label={t("removeFilter", { name: filter.label })}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-base leading-none text-gray-500"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        </>
        )}

        {keywordFormOpen && (
        <section className="rounded-[28px] border border-gray-200 bg-white px-4 py-4 dark:border-transparent dark:bg-white/2">
          {rules.length === 0 && <p className="text-sm text-flowTextMuted">{t("transactionKeywordEmpty")}</p>}
          {rules.length > 0 && (
            <div>
              <ul className="space-y-2">
                {(keywordsOpen ? rules : rules.slice(0, 2)).map((rule) => (
                  <li key={`${rule.pattern}:${rule.amountCents ?? ""}`} className="flex items-center gap-2 text-sm text-gray-900 dark:text-white">
                    <span className="min-w-0 flex-1 truncate">
                      {rule.pattern.split("\n").join(" + ")}
                      {rule.amountCents != null ? ` · ${formatMoney(rule.amountCents, locale)}` : ""}
                    </span>
                    <div className="relative min-w-0 max-w-[9rem]">
                      <select
                        value={rule.categoryName}
                        aria-label={`Category for ${rule.pattern}`}
                        onChange={(event) => changeKeywordCategory(rule.pattern, event.target.value, rule.amountCents)}
                        className="w-full appearance-none truncate rounded-lg border border-gray-300 bg-white py-1.5 pl-2.5 pr-8 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 forced-colors:appearance-auto"
                      >
                        {categoryNames.map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                      <ChevronDownIcon aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 forced-colors:hidden" />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeKeyword(rule.pattern, rule.amountCents)}
                      aria-label={`Remove ${rule.pattern}`}
                      className="shrink-0 rounded-lg p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-500 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
              {rules.length > 2 && (
                <button
                  type="button"
                  onClick={() => setKeywordsOpen((open) => !open)}
                  className="mt-2 text-sm font-medium text-flow-primary"
                >
                  {keywordsOpen ? "Show less" : `Show all ${rules.length}`}
                </button>
              )}
            </div>
          )}
        </section>
        )}

        </>}
        {preview && (
          <section className="rounded-[28px] border border-gray-200 bg-white px-6 py-5 dark:border-transparent dark:bg-white/2">
            <h2 className="mb-1 text-xs font-semibold uppercase text-gray-900 dark:text-white/50">
              {setupImport ? t("bankSetupReviewImport") : "Import preview"}
            </h2>
            <p className="text-sm text-gray-900 dark:text-white">
              {setupImport ? t("bankSetupImportCount", { count: newRows.length, duplicates: preview.length - newRows.length }) : (
                <>
                  {newRows.length} to add
                  {newRows.length > 0 ? `, ${formatMonthLabel(newRows[newRows.length - 1].transactionDate.slice(0, 7), locale)} to ${formatMonthLabel(newRows[0].transactionDate.slice(0, 7), locale)}` : ""}
                  . {preview.length - newRows.length} already saved
                  {skippedRows.length ? `, ${skippedRows.length} unreadable` : ""}.
                </>
              )}
            </p>
            {importAccount && (
              <div className="mt-4">
                {importAccounts.length > 1 && (
                  <label className="mb-3 block text-sm font-medium text-gray-900 dark:text-white">
                    {t("accountName")}
                    <select value={openingAccountKey(importAccount.id)} disabled={saving} onChange={(event) => {
                      setOpeningAccountId(decodeURIComponent(event.target.value));
                      setOpeningDraft("");
                      setOpeningError(false);
                    }} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 dark:border-white/15 dark:bg-[#18191E]">
                      {importAccounts.map((account) => (
                        <option key={account.id} value={openingAccountKey(account.id)}>{account.name || t("accountName")}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label htmlFor="setup-opening-balance" className="text-sm font-semibold text-gray-900 dark:text-white">
                  {t("bankSetupBalanceTitle")}
                </label>
                <p id="setup-balance-description" className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                  {t("bankSetupBalanceDescription", { account: importAccount.name || t("accountName") })}
                </p>
                <input
                  id="setup-opening-balance"
                  type="text"
                  inputMode="decimal"
                  placeholder={formatMoney(0, locale)}
                  value={openingDraft}
                  disabled={saving}
                  aria-required="true"
                  aria-invalid={openingError}
                  aria-describedby={openingError ? "setup-balance-description setup-balance-error" : "setup-balance-description"}
                  onChange={(event) => {
                    setOpeningDraft(event.target.value);
                    setOpeningError(false);
                  }}
                  className="mt-2 w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2.5 text-base text-gray-900 dark:border-white/15 dark:text-white"
                />
                {openingError && <p id="setup-balance-error" role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{t("amountError")}</p>}
              </div>
            )}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setupImport ? router.replace(BANK_SETUP_PATH) : setPreview(null)}
                className="flex-1 rounded-lg border border-gray-300 px-4 py-3 text-sm text-gray-700 dark:border-white/15 dark:text-gray-200"
              >
                {t("cancel")}
              </button>
              <button
                type="button"
                onClick={confirmImport}
                disabled={saving || !importAccount}
                className="flex-1 rounded-lg bg-flow-primary px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
              >
                {saving ? t("settingsSaving") : setupImport ? t("bankSetupContinue") : t("bankImportSaveBalance")}
              </button>
            </div>
            {newRows.length > 0 && (
              <button
                type="button"
                onClick={() => setPreviewOpen((open) => !open)}
                className="mt-3 text-sm font-medium text-flow-primary"
              >
                {previewOpen ? "Hide operations" : "Review operations"}
              </button>
            )}
            {previewOpen && <div className="mt-4 space-y-3">
              {newRows.map((row) => {
                const bankPath = setupImport ? bankCategoryPath(row.bankCategory, row.bankSubcategory) : null;
                const bankLabel = bankPath && [bankPath.parent, bankPath.child].filter((name) => name !== null)
                  .map((name) => locale === "fr" ? name : categoryDisplayName({ name })).join(" · ");
                return (
                  <article
                    key={row.id}
                    className={`rounded-2xl border border-gray-200 p-3 dark:border-white/10 ${
                      row.duplicate ? "opacity-50" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 break-words text-sm font-medium leading-snug text-gray-900 dark:text-white">
                          {row.fullLabel}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                          {row.transactionDate}
                          {row.bankCategory ? ` · ${row.bankCategory}` : ""}
                          {row.duplicate ? " · Duplicate" : ""}
                          {row.needsReview && !row.duplicate && !bankLabel ? ` · ${t("bankImportCategoryReview")}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="money text-sm font-semibold text-gray-900 dark:text-white">
                          {signedMoney(row.amountCents, locale)}
                        </p>
                        <p className="text-[10px] uppercase text-gray-400">{KIND_LABEL[row.kind]}</p>
                      </div>
                    </div>
                    <select
                        value={row.categoryName ?? ""}
                        disabled={saving || savedImport !== null}
                        onChange={(event) => updatePreview(row.id, event.target.value)}
                        className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                        aria-label={`Category for ${row.fullLabel}`}
                      >
                        <option value="">{bankLabel || t("uncategorized")}</option>
                        {categoryNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                  </article>
                );
              })}
            </div>}
          </section>
        )}

        {!setupImport && <>
        {!advancedSearch && <div role="tablist" className="grid grid-cols-2 gap-1 rounded-full bg-gray-100 p-1 dark:bg-[#12141A]">
          {([
            ["posted", t("postedTab")],
            ["upcoming", t("upcoming")],
          ] as const).map(([id, label]) => {
            const selected = ledgerTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                disabled={Boolean(evidenceKey) && id === "upcoming"}
                onClick={() => {
                  const params = new URLSearchParams(searchParams.toString());
                  if (id === "upcoming") params.set("tab", "upcoming");
                  else params.delete("tab");
                  router.replace(`/transactions${params.size ? `?${params}` : ""}`);
                }}
                className={`rounded-full px-2 py-2 text-center text-[13px] leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-primary dark:focus-visible:outline-white/70 ${selected ? "bg-white font-semibold text-gray-900 shadow-sm dark:bg-[#3A4150] dark:text-white" : "text-gray-600 dark:text-gray-400"}`}
              >
                {label}
              </button>
            );
          })}
        </div>}
        {ledgerTab === "upcoming" && user ? (
          <UpcomingPeriod
            key={historyRevision}
            userId={user.id}
            month={period.to || period.from}
            accountId={settled.selectedId}
            includeSharedCharges={openingApplies(accounts.map(({ id }) => id), settled.selectedId, settled.defaultId)}
          />
        ) : visibleTransactions.length === 0 ? (
          <div className="px-2 py-6 text-center">
            <p className="text-sm text-gray-500">
              {advancedSearch || manualQuery.trim()
                ? t("noSearchResults")
                : categoryIds.length === 1 && categoryIds[0] === UNCATEGORIZED
                  ? t("everyCategorized")
                  : t("noFilterResults")}
            </p>
            {manualQuery.trim() && (
              <button type="button" onClick={() => updateQuery("")} className="mt-3 text-sm font-medium text-flow-primary">
                {t("showAll")}
              </button>
            )}
          </div>
        ) : (
          groupedTransactions.map((group) => (
            <section key={group.date}>
              <h2 className="mb-2 px-1 text-sm font-semibold text-gray-900 dark:text-white">{formatTransactionDate(group.date, locale)}</h2>
              <div className="overflow-hidden rounded-[24px] border border-gray-200 bg-white dark:border-white/10 dark:bg-[#17191F]">
                {group.rows.map((transaction, index) => {
                  const cents = Number(transaction.amount_cents);
                  const category = categories.find((item) => item.id === transaction.category_id);
                  const name = category ? (locale === "fr" ? category.name : categoryDisplayName(category)) : t("uncategorized");
                  const iconName = category ? `${category.name} ${categoryDisplayName(category)}` : "Other";
                  const color = category?.color ?? transaction.categories?.color ?? "#6B7280";
                  return (
                    <button
                      key={transaction.id}
                      type="button"
                      onClick={() => setEditing(transaction)}
                      title={transaction.full_label}
                      className={`flex w-full items-center gap-3 px-3 py-3 text-left ${index > 0 ? "border-t border-gray-200 dark:border-white/10" : ""}`}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: color }}>
                        <CategoryIcon name={iconName} className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{displayMerchant(transaction.full_label)}</span>
                        <span className="block truncate text-xs text-gray-500">{name}</span>
                      </span>
                      <span className={`shrink-0 text-sm font-semibold tabular-nums ${cents > 0 ? "text-[#34D399]" : "text-gray-900 dark:text-white"}`}>
                        {signedMoney(cents, locale, transaction.currency || "EUR")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))
        )}
        {ledgerTab === "posted" && sortedTransactions.length > pageLimit && (
          <LoadMoreOperations onLoad={() => setPagination({ scope: paginationScope, limit: pageLimit + OPERATIONS_PAGE_SIZE })} />
        )}
        </>}
      </main>
      {!setupImport && showScrollTop && <ScrollTopButton targetRef={mainRef} />}
      {filtersOpen && createPortal(
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40" onClick={() => setFiltersOpen(false)}>
          <form
            className="flex max-h-[min(40rem,90dvh)] w-full max-w-md flex-col rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] dark:bg-[#18191E]"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              setOpenBound(null);
              setFiltersOpen(false);
            }}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-gray-900 dark:text-white">{t("filters")}</h2>
              {!evidenceKey && (
                <Link
                  href="/search?from=%2Ftransactions"
                  onNavigate={() => setFiltersOpen(false)}
                  className="inline-flex min-h-9 items-center text-sm font-medium text-flow-primary"
                >
                  {t("operationSearchAdvanced")}
                </Link>
              )}
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
              <div>
                <p className="text-sm text-gray-500">{t("period")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[
                    { label: t("allDates"), from: "", to: "", active: !period.from && !period.to },
                    { label: t("currentMonth"), from: todayMonth, to: todayMonth, active: period.from === todayMonth && period.to === todayMonth },
                    { label: t("threeMonths"), from: shiftMonthKey(todayMonth, -2), to: todayMonth, active: period.from === shiftMonthKey(todayMonth, -2) && period.to === todayMonth },
                    { label: t("thisYear"), from: `${now.getFullYear()}-01`, to: todayMonth, active: period.from === `${now.getFullYear()}-01` && period.to === todayMonth },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      aria-pressed={preset.active}
                      onClick={() => updateFilters(preset.from, preset.to, categoryIds)}
                      className={`rounded-full px-3 py-1.5 text-sm ${preset.active ? "bg-flow-primary text-white" : "bg-[#F5F7FA] text-gray-700 dark:bg-white/10 dark:text-gray-200"}`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="mt-3 flex gap-2">
                  {([
                    ["from", t("periodFrom"), periodFrom],
                    ["to", t("periodTo"), periodTo],
                  ] as const).map(([bound, label, value]) => (
                    <button
                      key={bound}
                      type="button"
                      aria-expanded={openBound === bound}
                      onClick={() => setOpenBound((current) => current === bound ? null : bound)}
                      className={`block min-w-0 flex-1 rounded-2xl border px-3 py-2 text-left ${openBound === bound ? "border-flow-primary" : "border-[#E6E8EE] dark:border-white/10"} bg-[#F5F7FA] dark:bg-[#23262F]`}
                    >
                      <span className="block text-xs text-gray-500">{label}</span>
                      <span className="mt-1 block truncate text-base text-gray-900 dark:text-white">{value ? formatMonthLabel(value, locale).replace(/^./, (letter) => letter.toLocaleUpperCase(locale === "fr" ? "fr-FR" : "en-US")) : t("choosePeriod")}</span>
                    </button>
                  ))}
                </div>
                {openBound && (
                  <div className="mt-2 max-h-44 overflow-y-auto rounded-2xl border border-[#E6E8EE] dark:border-white/10">
                    {Array.from({ length: 36 }, (_, index) => shiftMonthKey(todayMonth, -index)).map((month) => {
                      const selected = (openBound === "from" ? periodFrom : periodTo) === month;
                      const label = formatMonthLabel(month, locale).replace(/^./, (letter) => letter.toLocaleUpperCase(locale === "fr" ? "fr-FR" : "en-US"));
                      return (
                        <button
                          key={month}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            updateFilters(openBound === "from" ? month : periodFrom, openBound === "to" ? month : periodTo, categoryIds);
                            setOpenBound(null);
                          }}
                          className={`block w-full px-3 py-2.5 text-left text-sm ${selected ? "bg-flow-primary/15 font-semibold text-flow-primary" : "text-gray-900 dark:text-white"}`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div>
                <p className="text-sm text-gray-500">{t("category")}</p>
                <input
                  type="search"
                  value={categoryQuery}
                  onChange={(event) => setCategoryQuery(event.target.value)}
                  placeholder={t("searchCategories")}
                  aria-label={t("searchCategories")}
                  className="mt-2 w-full rounded-2xl border border-[#E6E8EE] bg-[#F5F7FA] px-3 py-3 text-base text-gray-900 dark:border-white/10 dark:bg-[#23262F] dark:text-white"
                />
                {categoryIds.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {categoryIds.map((id) => (
                      <button key={id} type="button" onClick={() => toggleCategory(id)} className="inline-flex max-w-full items-center gap-1 rounded-full bg-flow-primary/15 py-1 pl-3 pr-2 text-sm text-gray-900 dark:text-white">
                        <span className="truncate">{categoryLabel(id)}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-2 max-h-48 overflow-y-auto">
                  {showUncategorized && (
                    <button type="button" onClick={() => toggleCategory(UNCATEGORIZED)} className="flex w-full items-center gap-3 py-2 text-left" aria-pressed={categoryIds.includes(UNCATEGORIZED)}>
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${categoryIds.includes(UNCATEGORIZED) ? "border-flow-primary bg-flow-primary text-white" : "border-gray-400"}`}>
                        {categoryIds.includes(UNCATEGORIZED) && <svg viewBox="0 0 16 16" className="h-3 w-3"><path d="M3.5 8.2 6.4 11l6.1-6.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm text-gray-900 dark:text-white">{t("uncategorized")}</span>
                      <span className="text-xs text-gray-500">{uncategorizedCount}</span>
                    </button>
                  )}
                  {categoryChoices.map((category) => {
                    const selected = categoryIds.includes(category.id);
                    return (
                      <button key={category.id} type="button" onClick={() => toggleCategory(category.id)} className="flex w-full items-center gap-3 py-2 text-left" aria-pressed={selected}>
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${selected ? "border-flow-primary bg-flow-primary text-white" : "border-gray-400"}`}>
                          {selected && <svg viewBox="0 0 16 16" className="h-3 w-3"><path d="M3.5 8.2 6.4 11l6.1-6.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm text-gray-900 dark:text-white">{category.name}</span>
                      </button>
                    );
                  })}
                  {categoryNeedle && categoryChoices.length === 0 && !showUncategorized && (
                    <p className="py-3 text-sm text-gray-500">{t("noCategoryMatch")}</p>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-4 flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => {
                  updateFilters("", "", []);
                  setCategoryQuery("");
                  setOpenBound(null);
                }}
                disabled={activeFilters === 0}
                className="h-12 flex-1 rounded-xl bg-gray-100 px-3 text-sm font-medium text-gray-800 disabled:opacity-40 dark:bg-white/10 dark:text-gray-100"
              >
                {t("resetFilters")}
              </button>
              <button type="submit" className="h-12 flex-1 rounded-xl bg-flow-primary px-3 text-sm font-semibold text-white">
                {t("applyFilters")}
              </button>
            </div>
          </form>
        </div>,
        document.body,
      )}
      {confirmClear && createPortal(
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 sm:items-center" onClick={() => !clearing && setConfirmClear(false)}>
          <div className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] dark:bg-[#18191E] sm:rounded-3xl" onClick={(event) => event.stopPropagation()}>
            <p className="text-sm text-gray-700 dark:text-gray-200">
              {advancedSearch || periodActive || categoryIds.length > 0 || manualQuery.trim() ? t("clearDespiteFilters") : t("clearAll")}
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setConfirmClear(false)} disabled={clearing} className="h-11 flex-1 rounded-xl bg-gray-100 text-sm font-medium text-gray-900 dark:bg-white/10 dark:text-white">{t("cancel")}</button>
              <button type="button" onClick={clearTransactions} disabled={clearing} className="h-11 flex-1 rounded-xl bg-red-600 text-sm font-medium text-white disabled:opacity-60">{clearing ? t("clearing") : t("deleteAll")}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {editing && (
        <CategoryPicker
          categories={categories}
          title={editing.full_label}
          label={editing.full_label}
          currentCategoryId={editing.category_id}
          saving={savingCategory}
          onClose={() => setEditing(null)}
          onSave={saveCategory}
        />
      )}
      {(reading || saving) && (
        <div className="fixed inset-x-4 bottom-24 z-[70] rounded-2xl bg-flow-primary px-4 py-3 text-center text-sm font-semibold text-white shadow-lg">
          {reading ? "Reading the file…" : "Importing…"}
        </div>
      )}
    </div>
  );
}
