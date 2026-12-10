"use client";

import { useMemo, useState } from "react";
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useLocale } from "@/contexts/LocaleContext";
import { isBankOperationCode, legacyCategoryDuplicates, localizedCategoryName } from "@/lib/transactions/categoryNames";
import { labelKeywords } from "@/lib/transactions/suggestCategory";
import { keywordRulePattern, keywordRuleTerms } from "@/lib/transactions/categorize";

export type PickerCategory = {
  id: string;
  name: string;
  nameEn: string | null;
  nameFr: string | null;
  color: string;
  parentId: string | null;
};

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function categoryText(category: PickerCategory) {
  return fold([category.name, localizedCategoryName(category, "en"), localizedCategoryName(category, "fr"), category.nameEn, category.nameFr].filter(Boolean).join(" "));
}

function titleWord(word: string) {
  return word.toLowerCase().replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase());
}

export function CategoryPicker({
  categories,
  title,
  label,
  currentCategoryId,
  saving,
  onClose,
  onSave,
}: {
  categories: PickerCategory[];
  title: string;
  label: string;
  currentCategoryId: string | null;
  saving: boolean;
  onClose: () => void;
  onSave: (categoryId: string, keywords: readonly string[]) => void;
}) {
  const { locale, t } = useLocale();
  const duplicates = useMemo(() => legacyCategoryDuplicates(categories), [categories]);
  const selectableCategories = useMemo(() => {
    const parents = new Set(categories.map(({ parentId }) => parentId));
    return categories.filter(({ id, name }) => parents.has(id) || !isBankOperationCode(name));
  }, [categories]);
  const currentCategory = categories.find((category) => category.id === currentCategoryId);
  const currentParent = categories.find((category) => category.id === currentCategory?.parentId);
  const visibleCurrentCategory = currentCategoryId ? categories.find(({ id }) => id === duplicates.get(currentCategoryId)) ?? currentCategory : undefined;
  const currentCategoryPath = [currentParent, currentCategory]
    .filter((category) => category !== undefined)
    .map((category) => localizedCategoryName(category, locale))
    .join(" › ");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(currentCategoryId ?? "");
  const [selectedWords, setSelectedWords] = useState<string[]>([]);
  const [keywordDraft, setKeywordDraft] = useState("");
  const [keywordError, setKeywordError] = useState(false);
  const [openParents, setOpenParents] = useState<Set<string>>(
    () => new Set(visibleCurrentCategory?.parentId ? [visibleCurrentCategory.parentId] : []),
  );
  const visibleSelectedId = duplicates.get(selectedId) ?? selectedId;
  const words = useMemo(() => labelKeywords(label), [label]);
  const displayedWords = [...new Set([...words, ...selectedWords])];
  const draftWords = () => {
    if (!keywordDraft.trim()) return [];
    const pattern = keywordRulePattern([keywordDraft]);
    if (pattern) return keywordRuleTerms(pattern);
    setKeywordError(true);
    return null;
  };
  const addKeywords = () => {
    const added = draftWords();
    if (!added?.length) return;
    setSelectedWords((current) => [...new Set([...current, ...added])]);
    setKeywordDraft("");
    setKeywordError(false);
  };
  const needle = fold(query);

  const visibleIds = useMemo(() => {
    if (!needle) return null;
    const matches = new Set(selectableCategories.filter((category) => categoryText(category).includes(needle)).map(({ id }) => duplicates.get(id) ?? id));
    const ids = new Set(matches);
    for (const category of selectableCategories) {
      if (category.parentId && matches.has(category.parentId)) ids.add(category.id);
      if (category.parentId && matches.has(category.id)) ids.add(category.parentId);
    }
    return ids;
  }, [selectableCategories, duplicates, needle]);

  const byParent = useMemo(() => {
    const ids = new Set(selectableCategories.map((category) => category.id));
    const grouped = new Map<string | null, PickerCategory[]>();
    for (const category of selectableCategories) {
      if (duplicates.has(category.id)) continue;
      if (visibleIds && !visibleIds.has(category.id)) continue;
      const parentId = category.parentId && ids.has(category.parentId) ? category.parentId : null;
      const list = grouped.get(parentId) ?? [];
      list.push(category);
      grouped.set(parentId, list);
    }
    for (const list of grouped.values()) {
      list.sort((left, right) => localizedCategoryName(left, locale).localeCompare(localizedCategoryName(right, locale), locale));
    }
    return grouped;
  }, [selectableCategories, duplicates, visibleIds, locale]);

  const renderBranch = (parentId: string | null, depth: number) => (
    (byParent.get(parentId) ?? []).map((category) => {
      const children = byParent.get(category.id) ?? [];
      const expanded = needle.length > 0 || openParents.has(category.id);
      const name = localizedCategoryName(category, locale);
      return (
        <div key={category.id}>
          <div className="flex items-center gap-1" style={{ paddingLeft: depth * 16 }}>
            {children.length > 0 ? (
              <button
                type="button"
                aria-label={t(expanded ? "transactionCollapseCategory" : "transactionExpandCategory", { name })}
                aria-expanded={expanded}
                onClick={() => setOpenParents((current) => {
                  const next = new Set(current);
                  if (next.has(category.id)) next.delete(category.id);
                  else next.add(category.id);
                  return next;
                })}
                className="flex h-7 w-7 shrink-0 items-center justify-center text-gray-500"
              >
                {expanded ? <ChevronDownIcon className="h-4 w-4" /> : <ChevronRightIcon className="h-4 w-4" />}
              </button>
            ) : (
              <span className="w-7 shrink-0" />
            )}
            <button
              type="button"
              aria-pressed={visibleSelectedId === category.id}
              onClick={() => setSelectedId(category.id)}
              className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-left ${visibleSelectedId === category.id ? "bg-flow-primary/10" : ""}`}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
              <span className="min-w-0 truncate text-sm text-gray-900 dark:text-white">{name}</span>
              {visibleSelectedId === category.id && <CheckIcon aria-hidden="true" className="ml-auto h-4 w-4 shrink-0 text-flow-primary" />}
            </button>
          </div>
          {expanded && renderBranch(category.id, depth + 1)}
        </div>
      );
    })
  );

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 px-4 pb-4 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={t("transactionChooseCategory")}
        className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-3xl bg-white p-4 dark:bg-[#18191E]"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="break-words text-sm font-semibold text-gray-900 dark:text-white">{title}</p>
        <div className="mt-3 rounded-xl bg-gray-100 px-3 py-2 dark:bg-white/10">
          <p className="text-xs text-gray-600 dark:text-gray-300">{t("transactionCurrentCategory")}</p>
          <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
            {currentCategory && (
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: currentCategory.color }} />
            )}
            <span className="min-w-0 break-words">{currentCategoryPath || t("uncategorized")}</span>
          </p>
        </div>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("transactionFilterCategories")}
          aria-label={t("transactionFilterCategories")}
          className="mt-3 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
        />
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {renderBranch(null, 0)}
          {(byParent.get(null) ?? []).length === 0 && <p className="px-2 text-sm text-gray-500">{t("transactionNoMatchingCategories")}</p>}
        </div>
        <details className="mt-3 shrink-0 rounded-xl border border-gray-200 dark:border-white/15">
          <summary className="cursor-pointer rounded-xl px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200">
            {t("transactionRememberKeywords")}{selectedWords.length > 0 && ` · ${selectedWords.length}`}
          </summary>
          <div className="max-h-44 space-y-2 overflow-y-auto overscroll-contain border-t border-gray-200 p-3 dark:border-white/15">
            <p className="text-xs text-gray-600 dark:text-gray-400">{t("transactionKeywordsMatchAll")}</p>
            {words.length > 0 && <p className="text-xs font-medium text-gray-700 dark:text-gray-300">{t("transactionSuggestedKeywords")}</p>}
            {displayedWords.length > 0 && <div className="flex flex-wrap gap-2">
              {displayedWords.map((word) => (
                <button
                  key={word}
                  type="button"
                  aria-pressed={selectedWords.includes(word)}
                  disabled={saving}
                  onClick={() => setSelectedWords((current) => current.includes(word) ? current.filter((value) => value !== word) : [...current, word])}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${selectedWords.includes(word) ? "bg-flow-primary text-white" : "bg-gray-100 text-gray-800 dark:bg-white/10 dark:text-gray-100"}`}
                >
                  {titleWord(word)}
                </button>
              ))}
            </div>}
            <div className="flex gap-2">
              <input
                value={keywordDraft}
                onChange={(event) => {
                  setKeywordDraft(event.target.value);
                  setKeywordError(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addKeywords();
                  }
                }}
                disabled={saving}
                aria-invalid={keywordError}
                aria-label={t("transactionCustomKeywords")}
                placeholder={t("transactionCustomKeywords")}
                className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-base text-gray-900 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
              />
              <button type="button" onClick={addKeywords} disabled={!keywordDraft.trim() || saving}
                aria-label={t("transactionAddKeywords")}
                className="grid min-h-11 w-11 shrink-0 place-items-center rounded-lg border border-gray-300 text-gray-700 disabled:opacity-40 dark:border-white/15 dark:text-white">
                <PlusIcon aria-hidden="true" className="size-5" />
              </button>
            </div>
            {keywordError && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{t("transactionInvalidKeywords")}</p>}
          </div>
        </details>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-gray-300 px-4 py-3 text-sm text-gray-700 dark:border-white/15 dark:text-gray-200">
            {t("cancel")}
          </button>
          <button
            type="button"
            disabled={!selectedId || saving}
            onClick={() => {
              const added = draftWords();
              if (added) onSave(selectedId, [...new Set([...selectedWords, ...added])]);
            }}
            className="flex-1 rounded-xl bg-flow-primary px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
          >
            {t(saving ? "settingsSaving" : "save")}
          </button>
        </div>
      </div>
    </div>
  );
}
