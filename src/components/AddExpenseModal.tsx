"use client";

import { useState, useEffect } from "react";
import { Modal } from "./Modal";
import { Category } from "@/types";
import { createExpense } from "@/lib/supabase/expenses";
import { dayToDateString, ordinal } from "@/lib/date";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/contexts/ToastContext";
import { expenseCategoryChoices } from "@/lib/transactions/bankCategories";
import { isVariableSpendCategory } from "@/lib/transactions/categoryNames";

const daysOfMonth = Array.from({ length: 31 }, (_, i) => i + 1);

interface AddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  onExpenseAdded?: () => void;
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
}: AddExpenseModalProps) {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [expenseDay, setExpenseDay] = useState(() => new Date().getDate());
  const [selectedCurrency, setSelectedCurrency] = useState(currencies[0]);
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(
    categories[0] || null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mettre à jour la catégorie sélectionnée quand la liste change
  const choices = expenseCategoryChoices(categories.flatMap((category) => category.id ? [{ id: category.id, name: category.name, nameEn: category.nameEn ?? null, color: category.color, parentId: category.parentId ?? null }] : []));

  useEffect(() => {
    if (choices.length > 0 && (!selectedCategory || !choices.some((choice) => choice.id === selectedCategory.id))) {
      setSelectedCategory(categories.find((category) => category.id === choices[0]?.id) ?? null);
    }
  }, [categories, choices, selectedCategory]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      if (!user) {
        setError("You must be logged in to add an expense");
        setIsSubmitting(false);
        return;
      }

      if (!selectedCategory || !selectedCategory.id) {
        setError("Please select a category");
        setIsSubmitting(false);
        return;
      }

      if (!label.trim()) {
        setError("Please enter a label");
        setIsSubmitting(false);
        return;
      }

      const parsedAmount = parseFloat(amount);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        setError("Please enter a valid amount");
        setIsSubmitting(false);
        return;
      }

      await createExpense({
        user_id: user.id,
        label: label.trim(),
        amount: parsedAmount,
        currency: selectedCurrency.code,
        category_id: selectedCategory.id,
        expense_date: dayToDateString(expenseDay),
        expense_type: isVariableSpendCategory(selectedCategory) ? "variable" : "fixed_recurring",
      });

      // Réinitialiser le formulaire et fermer
      setLabel("");
      setAmount("");
      setExpenseDay(new Date().getDate());
      setSelectedCategory(categories[0] || null);
      setError(null);
      showSuccess(`Expense "${label.trim()}" added successfully`);
      onExpenseAdded?.();
      onClose();
    } catch (err) {
      console.error("Error adding expense:", err);
      const errorMessage = err instanceof Error
        ? err.message
        : "Error adding expense. Please try again.";
      setError(errorMessage);
      showError(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Expense">
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {categories.length === 0 && (
          <div className="rounded-lg bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-200 dark:border-yellow-800 px-4 py-3 text-sm text-yellow-700 dark:text-yellow-300">
            ⚠️ No categories available. Default categories should be created automatically on registration.
          </div>
        )}

        {/* Label */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-white mb-2">
            Label
          </label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Groceries"
            required
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
          />
        </div>

        {/* Amount */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-white mb-2">
            Amount
          </label>
          <div className="flex gap-2">
            <input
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

        {/* Day of the month */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-white mb-2">
            Day of the month
          </label>
          <select
            value={expenseDay}
            onChange={(e) => setExpenseDay(Number(e.target.value))}
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
          >
            {daysOfMonth.map((day) => (
              <option key={day} value={day}>
                {ordinal(day)}
              </option>
            ))}
          </select>
        </div>

        {/* Category */}
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-white mb-2">
            Category
          </label>
          <div className="grid grid-cols-2 gap-3">
            {categories.length === 0 ? (
              <div className="col-span-2 text-sm text-gray-500 dark:text-gray-400 text-center py-4">
                No categories available. Please create categories in settings.
              </div>
            ) : (
              choices.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setSelectedCategory(categories.find((item) => item.id === category.id) ?? null)}
                  className={`flex items-center gap-2 rounded-lg border-2 px-4 py-3 transition-all ${
                    selectedCategory?.id === category.id
                      ? "border-flow-primary bg-flow-primary/5 dark:bg-flow-primary/20"
                      : "border-gray-200 dark:border-gray-600 hover:border-gray-300 dark:hover:border-gray-500 bg-white dark:bg-gray-700"
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: category.color }}
                  />
                  <span
                    className={`text-sm font-medium ${
                      selectedCategory?.id === category.id
                        ? "text-flow-primary dark:text-flow-primary"
                        : "text-gray-700 dark:text-white"
                    }`}
                  >
                    {category.label}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Boutons d'action */}
        <div className="flex gap-3 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-4 py-2 text-sm font-medium text-gray-700 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-600"
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting || categories.length === 0}
            className="flex-1 rounded-lg bg-flow-primary px-4 py-2 text-sm font-medium text-white hover:bg-flow-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? "Adding..." : "Add Expense"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

