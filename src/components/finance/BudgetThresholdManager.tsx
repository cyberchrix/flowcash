"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronRightIcon, MagnifyingGlassIcon, PencilIcon, TrashIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/Modal";
import { BudgetAverageLabel } from "@/components/finance/BudgetAverageLabel";
import { useLocale } from "@/contexts/LocaleContext";
import { useToast } from "@/contexts/ToastContext";
import { discreetAmounts } from "@/lib/discreet";
import { parseOpeningInput } from "@/lib/finance/openingBalance";
import type { BudgetHistoricalAverage } from "@/lib/finance/spending";
import { formatMoney, formatMonthLabel } from "@/lib/i18n/messages";
import type { CategoryBudget } from "@/lib/supabase/budgets";
import { incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { categoryBankLabel, categoryDisplayName } from "@/lib/transactions/categoryNames";

type Category = {
  id: string;
  name: string;
  nameEn: string | null;
  nameFr: string | null;
  parentId: string | null;
  color: string;
};

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function BudgetThresholdManager({ month, categories, budgets, averageFor, onSave, onDelete, onCopy, onImportLegacy, onClose }: {
  month: string;
  categories: Category[];
  budgets: CategoryBudget[];
  averageFor: (categoryId: string) => BudgetHistoricalAverage | null;
  onSave: (categoryId: string, cents: number, existing?: CategoryBudget) => Promise<void>;
  onDelete: (budgetId: string) => Promise<void>;
  onCopy: () => Promise<number>;
  onImportLegacy?: () => Promise<void>;
  onClose: () => void;
}) {
  const { locale, t } = useLocale();
  const { showError, showSuccess } = useToast();
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<{ id: string; name: string; existing?: CategoryBudget } | null>(null);
  const [amount, setAmount] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const amountInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (selection) amountInput.current?.focus();
  }, [selection]);

  const nameOf = (category: Category) => locale === "fr" ? categoryBankLabel(category) || category.name : categoryDisplayName(category);
  const byId = new Map(categories.map((category) => [category.id, category]));
  const parentName = (category: Category) => {
    const parent = category.parentId ? byId.get(category.parentId) : undefined;
    return parent ? nameOf(parent) : undefined;
  };
  const income = incomeCategoryIds(categories);
  const configured = new Set(budgets.map((budget) => budget.category_id));
  const entries = budgets.map((budget) => {
    const category = byId.get(budget.category_id);
    return { budget, name: category ? nameOf(category) : t("uncategorized"), parent: category ? parentName(category) : undefined };
  }).sort((left, right) => left.name.localeCompare(right.name, locale));
  const needle = fold(query);
  const choices = categories
    .filter((category) => !income.has(category.id) && !configured.has(category.id))
    .map((category) => {
      const names = [category.name, categoryBankLabel(category), categoryDisplayName(category)].map(fold);
      return {
        category,
        matches: names.some((name) => name.includes(needle)),
        prefix: names.some((name) => name.startsWith(needle)),
      };
    })
    .filter(({ matches }) => matches)
    .sort((left, right) => Number(right.prefix) - Number(left.prefix)
      || nameOf(left.category).localeCompare(nameOf(right.category), locale));

  const choose = (choice: NonNullable<typeof selection>) => {
    setSelection(choice);
    setInvalid(false);
    setAmount(choice.existing && !discreetAmounts()
      ? new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 2 }).format(Number(choice.existing.amount_cents) / 100)
      : "");
  };

  const mutate = async (action: () => Promise<void>, error: Parameters<typeof t>[0]) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await action();
    } catch {
      showError(t(error));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selection || inFlight.current) return;
    let cents: number | null;
    try {
      cents = parseOpeningInput(amount);
    } catch {
      cents = null;
    }
    if (cents === null || cents < 0 || !Number.isSafeInteger(cents)) {
      setInvalid(true);
      return;
    }
    void mutate(async () => {
      await onSave(selection.id, cents, selection.existing);
      setSelection(null);
      setQuery("");
      showSuccess(t("budgetThresholdSaved"));
    }, "budgetThresholdSaveError");
  };

  return (
    <Modal isOpen onClose={onClose} disableClose={busy} title={t("budgetThresholdManage")}>
      <p className="text-sm capitalize text-gray-600 dark:text-gray-300">{formatMonthLabel(month, locale)}</p>
      <p className="mb-4 mt-1 text-xs text-gray-600 dark:text-gray-300">{t("budgetThresholdRecurring")}</p>
      {selection ? (
        <form onSubmit={submit} className="rounded-2xl bg-gray-50 p-3 dark:bg-white/5">
          <label htmlFor="budget-threshold-amount" className="block text-sm font-medium text-gray-900 dark:text-white">
            {t("budgetThresholdAmount", { category: selection.name })}
          </label>
          <BudgetAverageLabel average={averageFor(selection.id)} />
          <div className="mt-2 flex items-center gap-2">
            <input id="budget-threshold-amount" ref={amountInput} inputMode="decimal" value={amount} aria-invalid={invalid}
              aria-describedby={invalid ? "budget-threshold-error" : undefined}
              onChange={(event) => {
                setAmount(event.target.value);
                setInvalid(false);
              }}
              disabled={busy}
              className="min-h-11 w-full min-w-0 rounded-xl border border-gray-300 bg-white px-3 text-base dark:border-white/10 dark:bg-[#18191E] dark:text-white" />
            <button type="submit" disabled={busy} className="min-h-11 shrink-0 rounded-xl bg-[#6D4AFF] px-3 text-sm font-semibold text-white disabled:opacity-50">
              {t(busy ? "settingsSaving" : selection.existing ? "save" : "budgetThresholdAdd")}
            </button>
          </div>
          {invalid && <p id="budget-threshold-error" role="alert" className="mt-2 text-sm text-rose-700 dark:text-rose-300">{t("budgetThresholdInvalid")}</p>}
          <button type="button" disabled={busy} onClick={() => setSelection(null)} className="mt-1 min-h-11 px-1 text-sm text-gray-600 hover:underline dark:text-gray-300">
            {t("cancel")}
          </button>
        </form>
      ) : (
        <div>
          <label className="relative block">
            <span className="sr-only">{t("searchCategories")}</span>
            <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-500" />
            <input type="search" value={query} disabled={busy} onChange={(event) => setQuery(event.target.value)}
              placeholder={t("searchCategories")}
              className="min-h-11 w-full rounded-xl border border-gray-300 bg-white pr-3 pl-9 text-base dark:border-white/10 dark:bg-[#18191E] dark:text-white" />
          </label>
          <ul className="mt-2 max-h-40 divide-y divide-gray-200 overflow-y-auto overscroll-contain dark:divide-white/10">
            {choices.map(({ category }) => (
              <li key={category.id}>
                <button type="button" disabled={busy} onClick={() => choose({ id: category.id, name: nameOf(category) })}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-gray-900 hover:bg-gray-100 dark:text-white dark:hover:bg-white/10">
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block">{nameOf(category)}</span>
                    {category.parentId && <span className="block text-xs text-gray-600 dark:text-gray-300">{parentName(category)}</span>}
                  </span>
                  <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-gray-500" />
                </button>
              </li>
            ))}
          </ul>
          {!choices.length && <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{t("budgetThresholdNoMatch")}</p>}
        </div>
      )}

      <div className="mt-5 border-t border-gray-200 pt-3 dark:border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t("budgetThresholdList")}</h3>
          <button type="button" disabled={busy || Boolean(selection)}
            onClick={() => void mutate(async () => { showSuccess(t("budgetThresholdCopied", { count: await onCopy() })); }, "budgetThresholdCopyError")}
            className="min-h-11 rounded-lg text-xs font-medium text-[#5935D6] hover:underline disabled:opacity-50 dark:text-[#C4B5FD]">
            {t("budgetThresholdCopy")}
          </button>
        </div>
        {onImportLegacy && (
          <div className="mb-2 rounded-xl bg-gray-50 px-3 py-2 dark:bg-white/5">
            <p className="text-xs text-gray-600 dark:text-gray-300">{t("budgetRestoreLegacyHint")}</p>
            <button type="button" disabled={busy || Boolean(selection)}
              onClick={() => void mutate(async () => { await onImportLegacy(); showSuccess(t("budgetRestoreLegacyDone")); }, "budgetThresholdSaveError")}
              className="min-h-11 text-xs font-medium text-[#5935D6] hover:underline disabled:opacity-50 dark:text-[#C4B5FD]">
              {t("budgetRestoreLegacy")}
            </button>
          </div>
        )}
        {!entries.length && <p className="text-sm text-gray-600 dark:text-gray-300">{t("budgetThresholdEmpty")}</p>}
        <ul className="divide-y divide-gray-200 dark:divide-white/10">
          {entries.map(({ budget, name, parent }) => (
            <li key={budget.id} className="flex items-center gap-1">
              <div className="min-w-0 flex-1 py-2">
                <p className="text-sm font-medium text-gray-900 dark:text-white">{name}</p>
                {parent && <p className="text-xs text-gray-600 dark:text-gray-300">{parent}</p>}
                <p className="text-sm tabular-nums text-gray-600 dark:text-gray-300">
                  {formatMoney(Number(budget.amount_cents), locale)}{!budget.active && ` · ${t("budgetThresholdInactive")}`}
                </p>
                <BudgetAverageLabel average={averageFor(budget.category_id)} />
              </div>
              <button type="button" disabled={busy} aria-label={t("budgetThresholdEdit", { category: name })}
                onClick={() => choose({ id: budget.category_id, name, existing: budget })}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10">
                <PencilIcon aria-hidden="true" className="size-4" />
              </button>
              <button type="button" disabled={busy} aria-label={t("budgetThresholdDelete", { category: name })}
                onClick={() => void mutate(async () => {
                  await onDelete(budget.id);
                  if (selection?.id === budget.category_id) setSelection(null);
                }, "budgetThresholdDeleteError")}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-white/10">
                <TrashIcon aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
