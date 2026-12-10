"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/Header";
import { LoadingScreen } from "@/components/LoadingScreen";
import { AddExpenseModal } from "@/components/AddExpenseModal";
import { BottomNav } from "@/components/BottomNav";
import { useAuth } from "@/hooks/useAuth";
import { getFixedExpenses, deleteExpense, restoreFixedDebits, updateExpense } from "@/lib/supabase/expenses";
import { isGuestUser } from "@/lib/guest/session";
import { accountChoiceKey } from "@/lib/finance/accounts";
import type { RecurringBillSuggestion } from "@/lib/finance/recurringBillSuggestions";
import { getCategories } from "@/lib/supabase/categories";
import { Category } from "@/types";
import { TrashIcon, PencilIcon, CheckIcon, XMarkIcon, ArrowDownIcon, ArrowUpIcon, EyeIcon, EyeSlashIcon, ChevronDownIcon, ChevronUpIcon, PlusIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { useModal } from "@/contexts/ModalContext";
import { Database } from "@/types/database";
import { dayToDateString, getDayOfMonth, ordinal } from "@/lib/date";
import { useToast } from "@/contexts/ToastContext";
import { ReconciliationSummary } from "@/components/expenses/ReconciliationSummary";
import { ExpenseOverview } from "@/components/expenses/ExpenseOverview";
import { formatCents } from "@/components/finance/PeriodControls";
import { expenseCategoryChoices } from "@/lib/transactions/bankCategories";
import { categoryDisplayName } from "@/lib/transactions/categoryNames";
import { isIncomeCategory } from "@/lib/transactions/suggestCategory";
import { useLocale } from "@/contexts/LocaleContext";
import { useDiscreet } from "@/hooks/useDiscreet";
import { discreetAmounts, HIDDEN_AMOUNT } from "@/lib/discreet";
import { formatDayMonth } from "@/lib/i18n/messages";

// Force dynamic rendering
export const dynamic = 'force-dynamic';

const daysOfMonth = Array.from({ length: 31 }, (_, i) => i + 1);

type Expense = Database["public"]["Tables"]["expenses"]["Row"] & {
  categories: { name: string; name_en?: string | null; color: string } | null;
};

export default function ExpensesPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const view = searchParams.get("view") === "summary" ? "summary" : "detail";
  const { showSuccess, showError } = useToast();
  const { openAddExpenseModal } = useModal();
  const { locale, t } = useLocale();
  useDiscreet();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringDebits, setRestoringDebits] = useState(false);
  const [suggestingBills, setSuggestingBills] = useState(false);
  const [billSuggestions, setBillSuggestions] = useState<RecurringBillSuggestion[] | null>(null);
  const [selectedSuggestion, setSelectedSuggestion] = useState<RecurringBillSuggestion | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editCategoryId, setEditCategoryId] = useState<string | null>(null);
  const [editDay, setEditDay] = useState(1);
  const [editType, setEditType] = useState<"fixed_recurring" | "fixed_once">("fixed_recurring");
  const [editDate, setEditDate] = useState("");
  const [editMatch, setEditMatch] = useState<"merchant" | "category" | "manual" | "none">("none");
  const [error, setError] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [groupByCategory, setGroupByCategory] = useState(true);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set());
  const [categoryFiltersOpen, setCategoryFiltersOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [actuals, setActuals] = useState<Record<string, { cents: number; status: string }>>({});

  const loadExpenses = async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      const [expensesData, categoriesData] = await Promise.all([
        getFixedExpenses(user.id),
        getCategories(user.id),
      ]);
      setExpenses(expensesData as Expense[]);
      setCategories(
        categoriesData.map((cat) => ({
          id: cat.id,
          name: cat.name,
          nameEn: cat.name_en ?? null,
          nameFr: cat.name_fr ?? null,
          color: cat.color,
          percent: 0,
          parentId: cat.parent_id ?? null,
        }))
      );
      setError(null);
    } catch (err) {
      console.error("Error loading data:", err);
      setError("Error loading data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExpenses();
  }, [user]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/auth");
    }
  }, [user, authLoading, router]);

  // Initialiser toutes les catégories comme expandées au premier chargement
  useEffect(() => {
    if (groupByCategory && expenses.length > 0 && expandedCategories.size === 0) {
      const grouped = expenses.reduce((acc, expense) => {
        const categoryName = expense.categories?.name || "Other";
        if (!acc[categoryName]) {
          acc[categoryName] = [];
        }
        acc[categoryName].push(expense);
        return acc;
      }, {} as Record<string, Expense[]>);
      
      const categoryNames = Object.keys(grouped);
      if (categoryNames.length > 0) {
        setExpandedCategories(new Set(categoryNames));
      }
    }
  }, [expenses, groupByCategory]);

  // Initialiser toutes les catégories comme sélectionnées au premier chargement
  useEffect(() => {
    if (categories.length > 0 && selectedCategories.size === 0) {
      const allCategoryNames = new Set(categories.map(cat => cat.name));
      // Ajouter aussi "Other" si des dépenses sans catégorie existent
      const hasOther = expenses.some(exp => !exp.categories || !exp.categories.name);
      if (hasOther) {
        allCategoryNames.add("Other");
      }
      setSelectedCategories(allCategoryNames);
    }
  }, [categories, expenses]);

  // Toggle une catégorie dans le filtre
  const toggleCategoryFilter = (categoryName: string) => {
    setSelectedCategories((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(categoryName)) {
        newSet.delete(categoryName);
      } else {
        newSet.add(categoryName);
      }
      return newSet;
    });
  };

  // Obtenir toutes les catégories disponibles (avec les dépenses existantes)
  const getAvailableCategories = () => {
    const categoryMap = new Map<string, Category>();
    categories.filter((cat) => !isIncomeCategory(cat.name)).forEach(cat => categoryMap.set(cat.name, cat));
    
    // Ajouter "Other" si des dépenses sans catégorie existent
    const hasOther = expenses.some(exp => !exp.categories || !exp.categories.name);
    if (hasOther && !categoryMap.has("Other")) {
      categoryMap.set("Other", {
        id: "other",
        name: "Other",
        color: "#A1A1A1",
        percent: 0,
      });
    }
    
    return Array.from(categoryMap.values());
  };

  const handleEdit = (expense: Expense) => {
    setEditingId(expense.id);
    setEditLabel(expense.label);
    setEditAmount(expense.amount.toString());
    setEditCategoryId(expense.category_id || null);
    setEditDay(getDayOfMonth(expense.expense_date));
    setEditType(expense.expense_type === "fixed_once" ? "fixed_once" : "fixed_recurring");
    setEditDate(expense.expense_date);
    setEditMatch(expense.match_mode ?? "none");
    setError(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditLabel("");
    setEditAmount("");
    setEditCategoryId(null);
    setEditDay(1);
    setError(null);
    
    // Restaurer le zoom sur iOS après l'annulation
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        const viewport = document.querySelector('meta[name="viewport"]');
        if (viewport) {
          viewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
          setTimeout(() => {
            viewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes');
          }, 100);
        }
        window.scrollTo(0, window.scrollY);
      }, 100);
    }
  };

  const handleSaveEdit = async (expenseId: string, currency: string) => {
    const parsedAmount = parseFloat(editAmount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setError(t("scheduledExpenseAmountRequired"));
      return;
    }

    if (!editLabel.trim()) {
      setError(t("scheduledExpenseLabelRequired"));
      return;
    }
    if (editType === "fixed_once" && !editDate) {
      setError(t("scheduledExpenseDateRequired"));
      return;
    }

    setError(null);

    try {
      const current = expenses.find((expense) => expense.id === expenseId);
      await updateExpense(expenseId, {
        label: editLabel.trim(),
        amount: parsedAmount,
        category_id: editCategoryId,
        expense_date: editType === "fixed_once" ? editDate : dayToDateString(editDay),
        expense_type: editType,
        match_mode: editMatch,
        match_pattern: editMatch === "merchant"
          ? (current?.label === editLabel.trim() ? current.match_pattern || editLabel.trim() : editLabel.trim())
          : null,
      });
      await loadExpenses();
      setEditingId(null);
      setEditLabel("");
      setEditAmount("");
      setEditCategoryId(null);
      setEditDay(1);
      showSuccess(`Expense "${editLabel.trim()}" updated successfully`);
      
      // Restaurer le zoom sur iOS après la validation
      if (typeof window !== 'undefined') {
        // Attendre un peu pour que le DOM se mette à jour
        setTimeout(() => {
          // Forcer le zoom à 1 et restaurer la position de scroll
          const viewport = document.querySelector('meta[name="viewport"]');
          if (viewport) {
            viewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
            setTimeout(() => {
              viewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes');
            }, 100);
          }
          // Restaurer la position de scroll
          window.scrollTo(0, window.scrollY);
        }, 100);
      }
    } catch (err) {
      console.error("Error updating expense:", err);
      const errorMessage = err instanceof Error
        ? err.message
        : "Error updating expense";
      setError(errorMessage);
      showError(errorMessage);
    }
  };

  const handleToggleActive = async (expenseId: string, currentActive: boolean) => {
    const expense = expenses.find((e) => e.id === expenseId);
    const expenseLabel = expense?.label || "expense";
    
    setError(null);
    try {
      await updateExpense(expenseId, {
        active: !currentActive,
      });
      await loadExpenses();
      showSuccess(
        `Expense "${expenseLabel}" ${!currentActive ? "enabled" : "disabled"} successfully`
      );
    } catch (err) {
      console.error("Error toggling expense:", err);
      const errorMessage = err instanceof Error
        ? err.message
        : "Error toggling expense";
      setError(errorMessage);
      showError(errorMessage);
    }
  };

  const handleDelete = async (expenseId: string) => {
    if (!confirm("Are you sure you want to delete this expense?")) {
      return;
    }

    const expense = expenses.find((e) => e.id === expenseId);
    const expenseLabel = expense?.label || "expense";

    setDeletingId(expenseId);
    setError(null);

    try {
      await deleteExpense(expenseId);
      // Recharger la liste
      await loadExpenses();
      showSuccess(`Expense "${expenseLabel}" deleted successfully`);
    } catch (err) {
      console.error("Error deleting expense:", err);
      const errorMessage = err instanceof Error
        ? err.message
        : "Error deleting expense";
      setError(errorMessage);
      showError(errorMessage);
    } finally {
      setDeletingId(null);
    }
  };

  const handleRestoreDebits = async () => {
    if (!user || restoringDebits) return;
    setRestoringDebits(true);
    try {
      const count = await restoreFixedDebits(user.id);
      if (count) await loadExpenses();
      showSuccess(count ? t("restoreFixedDebitsSaved", { count }) : t("restoreFixedDebitsNone"));
    } catch {
      showError(t("restoreFixedDebitsError"));
    } finally {
      setRestoringDebits(false);
    }
  };

  const handleSuggestBills = async () => {
    if (!user || suggestingBills) return;
    setSuggestingBills(true);
    try {
      const response = await fetch("/api/expenses/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: localStorage.getItem(accountChoiceKey(user.id, "default")) }),
      });
      if (!response.ok) throw new Error("Could not suggest bills");
      const result: { suggestions: RecurringBillSuggestion[] } = await response.json();
      setBillSuggestions(result.suggestions);
    } catch {
      showError(t("suggestBillsError"));
    } finally {
      setSuggestingBills(false);
    }
  };

  const formatCurrency = (amount: number, currency: string) => {
    if (discreetAmounts()) return HIDDEN_AMOUNT;
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  const selectView = (next: "summary" | "detail") => {
    router.replace(next === "summary" ? "/expenses?view=summary" : "/expenses", { scroll: false });
  };

  if (authLoading || (view === "detail" && loading)) {
    return <LoadingScreen />;
  }

  if (!user) {
    return null; // Redirection en cours
  }

  const hiddenCategoryCount = getAvailableCategories().filter((category) => !selectedCategories.has(category.name)).length;

  return (
    <>
      <div id="page-top-anchor" className="absolute top-0 left-0 w-1 h-1 opacity-0 pointer-events-none" aria-hidden="true" />
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-flowBg px-5 dark:bg-transparent lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none">
      <Header />

      <main className="min-h-0 flex-1 space-y-6 overflow-y-auto pt-[var(--availo-header)] pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:pb-4">
        <div className="grid grid-cols-2 rounded-full bg-white p-1 dark:bg-white/5">
          {(["detail", "summary"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => selectView(key)}
              className={`rounded-full px-3 py-2 text-sm font-medium ${
                view === key ? "bg-flow-primary text-white" : "text-gray-500 dark:text-gray-400"
              }`}
            >
              {t(key === "summary" ? "overview" : "expensePlan")}
            </button>
          ))}
        </div>
        {view === "summary" ? (
          <ExpenseOverview />
        ) : (
        <div
          className="rounded-[28px] bg-white dark:bg-white/2 border border-gray-200 dark:border-transparent px-6 py-5"
          style={{
            boxShadow: "0 1px 2px 0 rgba(0, 0, 0, 0.05)",
          }}
        >
          <div className="mb-2 flex items-center justify-between gap-3">
            <h1 className="text-xs font-semibold uppercase text-gray-900 dark:text-white/50">
              {t("scheduledExpenses")}
            </h1>
            <button
              type="button"
              onClick={openAddExpenseModal}
              aria-label={t("addScheduledExpense")}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-flow-primary text-white shadow-flowSoft hover:bg-flow-primary/90"
            >
              <PlusIcon className="h-5 w-5" />
            </button>
          </div>
          {!isGuestUser(user.id) && (
            <div className="mb-2 flex flex-wrap items-center gap-x-4">
              <button type="button" disabled={restoringDebits} onClick={handleRestoreDebits}
                className="inline-flex min-h-11 items-center text-sm font-medium text-[#5935D6] hover:underline disabled:opacity-50 dark:text-[#C4B5FD]">
                {t(restoringDebits ? "settingsSaving" : "restoreFixedDebits")}
              </button>
              <button type="button" disabled={suggestingBills} onClick={handleSuggestBills}
                className="inline-flex min-h-11 items-center text-sm font-medium text-[#5935D6] hover:underline disabled:opacity-50 dark:text-[#C4B5FD]">
                {t(suggestingBills ? "suggestBillsLoading" : "suggestBills")}
              </button>
            </div>
          )}
          {billSuggestions && (
            <section aria-label={t("suggestBillsTitle")} aria-live="polite" className="mb-4 rounded-2xl border border-gray-200 px-4 py-3 dark:border-white/10">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t("suggestBillsTitle")}</h2>
              {billSuggestions.length === 0 ? (
                <p className="mt-1 text-sm text-flowTextMuted">{t("suggestBillsEmpty")}</p>
              ) : (
                <ul className="mt-1 divide-y divide-gray-200 dark:divide-white/10">
                  {billSuggestions.map((bill) => (
                    <li key={`${bill.label}-${bill.amountCents}-${bill.lastDate}`} className="flex items-start justify-between gap-3 py-2 text-sm text-gray-900 dark:text-white">
                      <div className="min-w-0">
                        <p className="break-words font-medium">{bill.label}</p>
                        <p className="text-xs text-flowTextMuted">
                          {t("suggestBillsLastPayment", { date: formatDayMonth(bill.lastDate, locale) })}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="tabular-nums">{formatCurrency(bill.amountCents / 100, "EUR")}</span>
                        <button type="button" aria-haspopup="dialog"
                          aria-label={t("suggestBillsAddLabel", { label: bill.label })}
                          onClick={() => setSelectedSuggestion(bill)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 font-medium text-[#5935D6] hover:bg-violet-50 dark:text-[#C4B5FD] dark:hover:bg-violet-400/10">
                          <PlusIcon aria-hidden="true" className="size-4" />
                          {t("suggestBillsAdd")}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <details className="group mb-4">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300 [&::-webkit-details-marker]:hidden">
              {t("expensePlanComparison")}
              <ChevronDownIcon aria-hidden="true" className="size-4 group-open:rotate-180" />
            </summary>
            <ReconciliationSummary userId={user.id} expenses={expenses} onActual={setActuals} />
          </details>
          <Link href="/budget#category-budgets" className="mb-3 inline-flex min-h-11 items-center text-sm font-medium text-[#5935D6] hover:underline dark:text-[#C4B5FD]">
            {t("scheduledExpensesBudgetLink")}
          </Link>

          {error && (
            <div className="mb-4 rounded-lg bg-red-50 border border-red-200 dark:bg-red-900/20 dark:border-red-700 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {expenses.length > 0 && (
            <>
              <div className="relative mb-4">
                <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("searchExpenses")}
                  aria-label={t("searchExpenses")}
                  className="w-full rounded-2xl border border-gray-200 bg-white py-3 pl-9 pr-3 text-base text-gray-900 dark:border-white/10 dark:bg-[#17191F] dark:text-white"
                />
              </div>
              {/* Nuage de catégories pour filtrage */}
              <div className="mb-4">
                <button
                  type="button"
                  onClick={() => setCategoryFiltersOpen((open) => !open)}
                  aria-expanded={categoryFiltersOpen}
                  className="mb-2 flex w-full items-center justify-between text-xs font-medium text-gray-700 dark:text-gray-300"
                >
                  <span>Filter by category{hiddenCategoryCount > 0 ? ` · ${hiddenCategoryCount} hidden` : ""}</span>
                  {categoryFiltersOpen ? <ChevronUpIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
                </button>
                {categoryFiltersOpen && <div className="flex flex-wrap gap-2">
                  {getAvailableCategories().map((category) => {
                    const isSelected = selectedCategories.has(category.name);
                    return (
                      <button
                        key={category.id}
                        onClick={() => toggleCategoryFilter(category.name)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                          isSelected
                            ? "bg-opacity-100 shadow-sm"
                            : "bg-opacity-30 opacity-60 hover:opacity-80"
                        }`}
                        style={{
                          backgroundColor: isSelected ? category.color : `${category.color}40`,
                          color: isSelected ? "#FFFFFF" : category.color,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: isSelected ? "#FFFFFF" : category.color }}
                        />
                        {categoryDisplayName(category)}
                      </button>
                    );
                  })}
                </div>}
              </div>

              {/* Boutons de tri et groupage */}
              <div className="mb-4 flex items-center gap-3">
                <button
                  onClick={() => setSortOrder(sortOrder === "desc" ? "asc" : "desc")}
                  className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-colors"
                  title={sortOrder === "desc" ? "Sort ascending" : "Sort descending"}
                >
                  {sortOrder === "desc" ? (
                    <ArrowDownIcon className="h-4 w-4" />
                  ) : (
                    <ArrowUpIcon className="h-4 w-4" />
                  )}
                  {sortOrder === "desc" ? "Desc" : "Asc"}
                </button>
                <button
                  onClick={() => setGroupByCategory(!groupByCategory)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                    groupByCategory
                      ? "bg-flow-primary text-white hover:bg-flow-primary/90"
                      : "text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600"
                  }`}
                >
                  {groupByCategory ? "By Category" : "All"}
                </button>
              </div>
            </>
          )}

          {expenses.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-gray-500 text-sm">
                {t("scheduledExpensesEmpty")}
              </p>
              <p className="text-gray-400 text-xs mt-2">
                {t("scheduledExpensesEmptyHint")}
              </p>
            </div>
          ) : (
            (() => {
              // Filtrer les dépenses par catégories sélectionnées
              const needle = query.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
              const filteredExpenses = expenses.filter((expense) => {
                const categoryName = expense.categories?.name || "Other";
                if (!selectedCategories.has(categoryName)) return false;
                if (!needle) return true;
                const haystack = [expense.label, categoryName, expense.match_pattern ?? ""]
                  .join(" ")
                  .normalize("NFD")
                  .replace(/\p{M}/gu, "")
                  .toLowerCase();
                return haystack.includes(needle);
              });

              // Trier les dépenses (actives d'abord, puis désactivées)
              const sortedExpenses = [...filteredExpenses].sort((a, b) => {
                const aActive = a.active !== false;
                const bActive = b.active !== false;
                // Trier par statut actif d'abord (actives en premier)
                if (aActive !== bActive) {
                  return aActive ? -1 : 1;
                }
                // Puis par montant
                const amountA = Number(a.amount);
                const amountB = Number(b.amount);
                return sortOrder === "desc" ? amountB - amountA : amountA - amountB;
              });

              if (!sortedExpenses.length) {
                return (
                  <div className="text-center py-8">
                    <p className="text-gray-500 dark:text-gray-400 text-sm">
                      {needle ? t("noSearchResults") : t("scheduledExpensesNoMatch")}
                    </p>
                  </div>
                );
              }

              const renderSectionItems = (items: Expense[]) => {
                if (!groupByCategory) {
                  return <div className="space-y-3">{items.map((expense) => renderExpenseItem(expense))}</div>;
                }

                const grouped = items.reduce((acc, expense) => {
                  const categoryName = expense.categories?.name || "Other";
                  if (!acc[categoryName]) acc[categoryName] = [];
                  acc[categoryName].push(expense);
                  return acc;
                }, {} as Record<string, Expense[]>);

                const sortedCategories = Object.entries(grouped).sort((a, b) => {
                  const total = (rows: Expense[]) => rows.reduce((sum, exp) => exp.active !== false ? sum + Number(exp.amount) : sum, 0);
                  const delta = total(a[1]) - total(b[1]);
                  return sortOrder === "desc" ? -delta : delta;
                });

                return (
                  <div className="space-y-6">
                    {sortedCategories.map(([categoryName, categoryExpenses]) => {
                      const categoryColor = categoryExpenses[0]?.categories?.color || "#A1A1A1";
                      const totalAmount = categoryExpenses.reduce((sum, exp) => exp.active !== false ? sum + Number(exp.amount) : sum, 0);
                      const currency = categoryExpenses[0]?.currency || "EUR";
                      const isExpanded = needle ? true : expandedCategories.has(categoryName);
                      return (
                        <div key={categoryName} className="space-y-3">
                          <button
                            onClick={() => setExpandedCategories((prev) => {
                              const next = new Set(prev);
                              if (next.has(categoryName)) next.delete(categoryName);
                              else next.add(categoryName);
                              return next;
                            })}
                            className="w-full flex items-center justify-between pb-2 border-b border-gray-200 dark:border-gray-700 hover:opacity-80 transition-opacity"
                          >
                            <div className="flex items-center gap-2">
                              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: categoryColor }} />
                              <span className="text-xs font-semibold text-gray-900 dark:text-white/50 uppercase">
                                {categoryDisplayName({ name: categoryName })}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="money text-xs font-medium text-gray-700 dark:text-gray-300">
                                {formatCurrency(totalAmount, currency)}
                              </span>
                              {isExpanded ? (
                                <ChevronUpIcon className="h-4 w-4 text-gray-500 dark:text-gray-400" />
                              ) : (
                                <ChevronDownIcon className="h-4 w-4 text-gray-500 dark:text-gray-400" />
                              )}
                            </div>
                          </button>
                          {isExpanded && (
                            <div className="space-y-3">
                              {categoryExpenses.map((expense) => renderExpenseItem(expense))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              };

              return renderSectionItems(sortedExpenses);
            })()
          )}
        </div>
        )}
      </main>

      <BottomNav />
      {selectedSuggestion && (
        <AddExpenseModal
          isOpen
          suggestion={selectedSuggestion}
          categories={categories}
          onClose={() => setSelectedSuggestion(null)}
          onExpenseAdded={() => {
            setBillSuggestions((current) => current?.filter((bill) => bill !== selectedSuggestion) ?? null);
            void loadExpenses();
          }}
        />
      )}
    </div>
    </>
  );

  function renderExpenseItem(expense: Expense) {
    const category = expense.categories;
    const categoryColor = category?.color || "#A1A1A1";
    const categoryName = category?.name || "Other";
    const isActive = expense.active !== false; // Par défaut true si undefined

    return (
      <div
        key={expense.id}
        className={`flex items-center justify-between p-4 rounded-lg bg-white dark:bg-white/2 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors ${
          !isActive ? "opacity-50" : ""
        }`}
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {/* Indicateur de catégorie */}
          <div
            className="h-10 w-1 rounded-full flex-shrink-0"
            style={{ backgroundColor: categoryColor }}
          />

          {/* Informations */}
          <div className="flex-1 min-w-0">
            {!groupByCategory && (
              <div className="flex items-center gap-2 mb-1">
                <span
                  className="h-2 w-2 rounded-full flex-shrink-0"
                  style={{ backgroundColor: categoryColor }}
                />
                <span className="text-xs font-medium text-gray-700 dark:text-gray-400 truncate">
                  {categoryDisplayName({ name: categoryName })}
                </span>
              </div>
            )}
            {editingId === expense.id ? (
              <>
                <input
                  type="text"
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full text-base font-medium text-gray-900 dark:text-white bg-white dark:bg-gray-700 px-2 py-1 border border-gray-300 dark:border-gray-600 rounded focus:border-flow-primary focus:outline-none focus:ring-1 focus:ring-flow-primary mb-1"
                  placeholder="Label"
                  style={{ fontSize: '16px' }}
                />
                <input
                  type="number"
                  step="0.01"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full text-base text-gray-900 dark:text-white bg-white dark:bg-gray-700 px-2 py-1 border border-gray-300 dark:border-gray-600 rounded focus:border-flow-primary focus:outline-none focus:ring-1 focus:ring-flow-primary mb-1"
                  aria-label={t("plannedExpenseAmount")}
                  autoFocus
                  style={{ fontSize: '16px' }}
                />
                <select
                  value={editCategoryId || ""}
                  onChange={(e) => setEditCategoryId(e.target.value || null)}
                  className="w-full text-base text-gray-900 dark:text-white bg-white dark:bg-gray-700 px-2 py-1 border border-gray-300 dark:border-gray-600 rounded focus:border-flow-primary focus:outline-none focus:ring-1 focus:ring-flow-primary mb-1"
                  style={{ fontSize: '16px' }}
                >
                  <option value="">No category</option>
                  {expenseCategoryChoices(categories.flatMap((cat) => cat.id ? [{ id: cat.id, name: cat.name, nameEn: cat.nameEn ?? null, color: cat.color, parentId: cat.parentId ?? null }] : [])).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
                {editType === "fixed_once" ? (
                  <input type="date" value={editDate} onChange={(event) => setEditDate(event.target.value)} aria-label={t("scheduledExpenseDate")}
                    className="w-full rounded border border-gray-300 bg-white px-2 py-1 text-base dark:border-gray-600 dark:bg-gray-700" />
                ) : <select
                  value={editDay}
                  onChange={(e) => setEditDay(Number(e.target.value))}
                  className="w-full text-base text-gray-900 dark:text-white bg-white dark:bg-gray-700 px-2 py-1 border border-gray-300 dark:border-gray-600 rounded focus:border-flow-primary focus:outline-none focus:ring-1 focus:ring-flow-primary"
                  style={{ fontSize: '16px' }}
                >
                  {daysOfMonth.map((day) => (
                    <option key={day} value={day}>
                      {t("scheduledExpenseOnDay", { day: locale === "fr" ? day : ordinal(day) })}
                    </option>
                  ))}
                </select>}
                <select value={editType} aria-label={t("scheduledExpenseFrequency")} onChange={(event) => setEditType(event.target.value === "fixed_once" ? "fixed_once" : "fixed_recurring")} className="w-full rounded border border-gray-300 bg-white px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-700">
                  <option value="fixed_recurring">{(expense.recurrence_months ?? 1) > 1
                    ? t("scheduledExpenseEveryMonths", { count: expense.recurrence_months ?? 1, day: editDay })
                    : t("scheduledExpenseRecurring")}</option>
                  <option value="fixed_once">{t("scheduledExpenseOnce")}</option>
                </select>
                <select value={editMatch} onChange={(event) => setEditMatch(event.target.value as typeof editMatch)} className="w-full rounded border border-gray-300 bg-white px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-700">
                  <option value="none">No automatic match</option>
                  <option value="merchant">Match merchant</option>
                  <option value="category">Match category</option>
                  <option value="manual">Manual only</option>
                </select>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                  {expense.label}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {expense.expense_type === "fixed_once" ? formatDayMonth(expense.expense_date, locale)
                    : (expense.recurrence_months ?? 1) > 1
                      ? t("scheduledExpenseEveryMonths", { count: expense.recurrence_months ?? 1, day: getDayOfMonth(expense.expense_date) })
                      : t("scheduledExpenseOnDay", { day: locale === "fr" ? getDayOfMonth(expense.expense_date) : ordinal(getDayOfMonth(expense.expense_date)) })}
                  {actuals[expense.id] ? ` · ${actuals[expense.id].status.replaceAll("_", " ")} · actual ${formatCents(actuals[expense.id].cents, expense.currency)}` : ""}
                </p>
              </>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {editingId === expense.id ? (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSaveEdit(expense.id, expense.currency);
                  }}
                  className="p-2 text-green-600 dark:text-white hover:bg-green-50 dark:hover:bg-white/10 rounded-lg transition-colors"
                  title="Save"
                >
                  <CheckIcon className="h-5 w-5" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCancelEdit();
                  }}
                  className="p-2 text-gray-500 dark:text-white hover:bg-gray-50 dark:hover:bg-white/10 rounded-lg transition-colors"
                  title="Cancel"
                >
                  <XMarkIcon className="h-5 w-5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleEdit(expense)}
                  disabled={deletingId === expense.id || editingId !== null}
                  aria-label={t("editPlannedExpense", { name: expense.label })}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 text-sm font-semibold tabular-nums hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-white/10 ${isActive ? "text-[#A2185C] dark:text-[#FF74B1]" : "text-gray-500 dark:text-gray-400"}`}
                >
                  <span className="money">
                    {formatCurrency(Number(expense.amount), expense.currency)}
                  </span>
                  <PencilIcon aria-hidden="true" className="size-4 shrink-0" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleActive(expense.id, isActive);
                  }}
                  disabled={deletingId === expense.id || editingId !== null}
                  className={`p-2 rounded-lg transition-colors disabled:opacity-50 ${
                    isActive
                      ? "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/10"
                      : "text-green-600 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/20"
                  }`}
                  title={isActive ? "Disable" : "Enable"}
                >
                  {isActive ? (
                    <EyeIcon className="h-5 w-5" />
                  ) : (
                    <EyeSlashIcon className="h-5 w-5" />
                  )}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(expense.id);
                  }}
                  disabled={deletingId === expense.id || editingId !== null}
                  className="p-2 text-red-500 dark:text-white hover:bg-red-50 dark:hover:bg-white/10 rounded-lg transition-colors disabled:opacity-50"
                  title="Delete"
                >
                  <TrashIcon className="h-5 w-5" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }
}

