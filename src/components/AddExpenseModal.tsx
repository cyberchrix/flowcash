"use client";

import { useState, useRef } from "react";
import { ChevronDownIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { useLocale } from "@/contexts/LocaleContext";
import { Modal } from "./Modal";
import { Category } from "@/types";
import { createExpense } from "@/lib/supabase/expenses";
import { dayToDateString, getDayOfMonth, ordinal } from "@/lib/date";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/contexts/ToastContext";
import { expenseCategoryChoices } from "@/lib/transactions/bankCategories";
import { categoryBankLabel } from "@/lib/transactions/categoryNames";
import { formatISODate, monthsBetween, shiftAnchor } from "@/lib/finance/period";
import type { RecurringBillSuggestion } from "@/lib/finance/recurringBillSuggestions";

function foldCategory(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

const daysOfMonth = Array.from({ length: 31 }, (_, i) => i + 1);
const extendedIntervals = [2, 3, 4, 6, 12];

function firstSuggestedMonth(suggestion: RecurringBillSuggestion, interval: number) {
  const monthsSincePayment = monthsBetween(suggestion.lastDate, formatISODate(new Date()));
  const cycles = Math.max(1, Math.ceil(monthsSincePayment / interval));
  return shiftAnchor("month", suggestion.lastDate, cycles * interval).slice(0, 7);
}

interface AddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  onExpenseAdded?: () => void;
  suggestion?: RecurringBillSuggestion;
}

const currencies = [
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "USD", symbol: "$", name: "US Dollar" },
  { code: "GBP", symbol: "£", name: "British Pound" },
];

export function AddExpenseModal({
  isOpen,
  onClose,
  categories,
  onExpenseAdded,
  suggestion,
}: AddExpenseModalProps) {
  const { user } = useAuth();
  const { locale, t } = useLocale();
  const categoryPicker = useRef<HTMLDetailsElement>(null);
  const [categoryQuery, setCategoryQuery] = useState("");
  const { showSuccess, showError } = useToast();
  const [label, setLabel] = useState(suggestion?.label ?? "");
  const [amount, setAmount] = useState(suggestion ? (suggestion.amountCents / 100).toFixed(2) : "");
  const [expenseDay, setExpenseDay] = useState(() => suggestion ? getDayOfMonth(suggestion.lastDate) : new Date().getDate());
  const [expenseDate, setExpenseDate] = useState(() => formatISODate(new Date()));
  const [frequency, setFrequency] = useState(() => suggestion ? String(suggestion.intervalMonths ?? "") : "1");
  const interval = Number(frequency);
  const expenseType = frequency === "fixed_once" ? "fixed_once" : "fixed_recurring";
  const [firstMonth, setFirstMonth] = useState(() => suggestion ? firstSuggestedMonth(suggestion, suggestion.intervalMonths ?? 1) : "");
  const [selectedCurrency, setSelectedCurrency] = useState(currencies[0]);
  const [selectedCategoryId, setSelectedCategoryId] = useState(suggestion?.categoryId ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choices = expenseCategoryChoices(categories.flatMap((category) => category.id ? [{ id: category.id, name: category.name, nameEn: category.nameEn ?? null, color: category.color, parentId: category.parentId ?? null }] : []));

  const byId = new Map(categories.map((category) => [category.id, category]));
  const options = choices.map((choice) => {
    const category = byId.get(choice.id);
    const parent = choice.parentId ? byId.get(choice.parentId) : undefined;
    const frenchLabel = [parent && categoryBankLabel(parent), category && categoryBankLabel(category)].filter(Boolean).join(" · ");
    return {
      ...choice,
      displayLabel: locale === "fr" && frenchLabel ? frenchLabel : choice.label,
      searchable: foldCategory(`${choice.label} ${frenchLabel} ${choice.name}`),
    };
  });
  const selectedOption = options.find((option) => option.id === selectedCategoryId) ?? (suggestion ? undefined : options[0]);
  const search = foldCategory(categoryQuery);
  const visibleOptions = options.filter((option) => option.searchable.includes(search));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);

    try {
      if (!user) {
        setError(t("scheduledExpenseSignIn"));
        setIsSubmitting(false);
        return;
      }

      if (!suggestion && !selectedOption) {
        setError(t("scheduledExpenseCategoryRequired"));
        setIsSubmitting(false);
        return;
      }

      if (!label.trim()) {
        setError(t("scheduledExpenseLabelRequired"));
        setIsSubmitting(false);
        return;
      }

      const parsedAmount = parseFloat(amount);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        setError(t("scheduledExpenseAmountRequired"));
        setIsSubmitting(false);
        return;
      }
      if (expenseType === "fixed_once" && !expenseDate) {
        setError(t("scheduledExpenseDateRequired"));
        return;
      }
      if (!frequency || (interval > 1 && !firstMonth)) {
        setError(t("scheduledExpenseChooseFrequency"));
        return;
      }

      await createExpense({
        user_id: user.id,
        label: label.trim(),
        amount: parsedAmount,
        currency: selectedCurrency.code,
        category_id: selectedOption?.id ?? null,
        expense_date: expenseType === "fixed_once" ? expenseDate : dayToDateString(expenseDay),
        expense_type: expenseType,
        ...(suggestion ? { match_mode: "merchant", match_pattern: suggestion.label } : {}),
        ...(interval > 1 ? { recurrence_months: interval, recurrence_anchor_month: `${firstMonth}-01` } : {}),
      });

      // Réinitialiser le formulaire et fermer
      setLabel("");
      setAmount("");
      setExpenseDay(new Date().getDate());
      setExpenseDate(formatISODate(new Date()));
      setFrequency("1");
      setSelectedCategoryId("");
      setError(null);
      showSuccess(t("scheduledExpenseAdded"));
      onExpenseAdded?.();
      onClose();
    } catch {
      const errorMessage = t("scheduledExpenseAddError");
      setError(errorMessage);
      showError(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t("addScheduledExpense")} disableClose={isSubmitting}>
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {!suggestion && options.length === 0 && (
          <div className="rounded-lg bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-200 dark:border-yellow-800 px-4 py-3 text-sm text-yellow-700 dark:text-yellow-300">
            {t("scheduledExpenseNoCategories")}
          </div>
        )}

        {/* Label */}
        <div>
          <label htmlFor="scheduled-expense-label" className="block text-sm font-medium text-gray-700 dark:text-white mb-2">
            {t("scheduledExpenseLabel")}
          </label>
          <input
            id="scheduled-expense-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t("scheduledExpenseExample")}
            required
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
          />
        </div>

        {/* Amount */}
        <div>
          <label htmlFor="scheduled-expense-amount" className="block text-sm font-medium text-gray-700 dark:text-white mb-2">
            {t("scheduledExpenseAmount")}
          </label>
          <div className="flex gap-2">
            <input
              id="scheduled-expense-amount"
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required
              className="flex-1 min-w-0 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
            />
            <select
              value={selectedCurrency.code}
              onChange={(e) => {
                const currency = currencies.find((c) => c.code === e.target.value);
                if (currency) setSelectedCurrency(currency);
              }}
              className="flex-shrink-0 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
            >
              {currencies.map((currency) => (
                <option key={currency.code} value={currency.code}>
                  {currency.symbol} {currency.code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="scheduled-expense-frequency" className="block text-sm font-medium text-gray-700 dark:text-white mb-2">
            {t("scheduledExpenseFrequency")}
          </label>
          <select id="scheduled-expense-frequency" value={frequency} required onChange={(event) => {
            const value = event.target.value;
            setFrequency(value);
            if (suggestion && Number(value) > 1) setFirstMonth(firstSuggestedMonth(suggestion, Number(value)));
          }}
            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-base text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-white">
            {suggestion && <option value="" disabled>{t("scheduledExpenseChooseFrequency")}</option>}
            <option value="1">{t("scheduledExpenseRecurring")}</option>
            {suggestion && extendedIntervals.map((months) => (
              <option key={months} value={months}>{t("scheduledExpenseEveryMonthsShort", { count: months })}</option>
            ))}
            <option value="fixed_once">{t("scheduledExpenseOnce")}</option>
          </select>
        </div>
        <div>
          <label htmlFor="scheduled-expense-due" className="block text-sm font-medium text-gray-700 dark:text-white mb-2">
            {t(expenseType === "fixed_once" ? "scheduledExpenseDate" : "scheduledExpenseDay")}
          </label>
          {expenseType === "fixed_once" ? (
            <input id="scheduled-expense-due" type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} required
              className="w-full min-w-0 rounded-lg border border-gray-300 bg-white px-4 py-2 text-base text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-white" />
          ) : (
          <select
            id="scheduled-expense-due"
            value={expenseDay}
            onChange={(e) => setExpenseDay(Number(e.target.value))}
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
          >
            {daysOfMonth.map((day) => (
              <option key={day} value={day}>
                {locale === "fr" ? day : ordinal(day)}
              </option>
            ))}
          </select>
          )}
        </div>

        {interval > 1 && (
          <div>
            <label htmlFor="scheduled-expense-start-month" className="mb-2 block text-sm font-medium text-gray-700 dark:text-white">
              {t("scheduledExpenseFirstMonth")}
            </label>
            <input id="scheduled-expense-start-month" type="month" value={firstMonth} onChange={(event) => setFirstMonth(event.target.value)}
              required className="w-full min-w-0 rounded-lg border border-gray-300 bg-white px-4 py-2 text-base text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-white" />
          </div>
        )}

        {options.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium text-gray-700 dark:text-white">{t("category")}</p>
            <details ref={categoryPicker} className="group rounded-xl border border-gray-200 dark:border-white/15" onToggle={(event) => {
              if (!event.currentTarget.open) setCategoryQuery("");
            }}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium text-gray-900 dark:text-white [&::-webkit-details-marker]:hidden">
                {selectedOption && <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: selectedOption.color }} />}
                <span className="min-w-0 flex-1">{selectedOption?.displayLabel ?? t(suggestion ? "uncategorized" : "category")}</span>
                <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-gray-500 group-open:rotate-180 dark:text-gray-300" />
              </summary>
              <div className="space-y-2 border-t border-gray-200 p-2 dark:border-white/10">
                <div className="relative">
                  <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-gray-500" />
                  <input
                    type="search"
                    value={categoryQuery}
                    onChange={(event) => setCategoryQuery(event.currentTarget.value)}
                    aria-label={t("searchCategories")}
                    placeholder={t("searchCategories")}
                    className="w-full rounded-lg bg-gray-100 py-2 pl-8 pr-2 text-base text-gray-900 dark:bg-white/10 dark:text-white"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto overscroll-contain">
                  {suggestion && <button type="button" onClick={() => setSelectedCategoryId("")}
                    className="flex min-h-10 w-full items-center rounded-lg px-2 py-2 text-left text-sm text-gray-800 hover:bg-gray-100 dark:text-white dark:hover:bg-white/10">
                    {t("uncategorized")}
                  </button>}
                  {visibleOptions.length === 0 && <p className="px-2 py-2 text-sm text-gray-500 dark:text-gray-400">{t("noCategoryMatch")}</p>}
                  {visibleOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={option.id === selectedOption?.id}
                      onClick={() => {
                        setSelectedCategoryId(option.id);
                        if (categoryPicker.current) {
                          categoryPicker.current.open = false;
                          categoryPicker.current.querySelector("summary")?.focus();
                        }
                      }}
                      className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-gray-800 hover:bg-gray-100 aria-pressed:bg-flow-primary/10 dark:text-white dark:hover:bg-white/10"
                    >
                      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />
                      {option.displayLabel}
                    </button>
                  ))}
                </div>
              </div>
            </details>
          </div>
        )}

        {/* Boutons d'action */}
        <div className="flex gap-3 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-4 py-2 text-sm font-medium text-gray-700 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-600"
            disabled={isSubmitting}
          >
            {t("cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting || (!suggestion && !selectedOption) || !frequency}
            className="flex-1 rounded-lg bg-flow-primary px-4 py-2 text-sm font-medium text-white hover:bg-flow-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t(isSubmitting ? "settingsSaving" : "addScheduledExpense")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

