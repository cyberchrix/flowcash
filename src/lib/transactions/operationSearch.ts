import { shiftAnchor, daysInMonth } from "@/lib/finance/period";

export type OperationSearchCriteria = {
  query: string;
  start: string;
  end: string;
  accountId: string;
  categoryId: string;
  amount: { direction: "all" | "expense" | "income"; exact: string; min: string; max: string };
};

export const operationSearchResultsPath = "/transactions?search=1";
let currentSearch: { userId: string; criteria: OperationSearchCriteria } | undefined;

export function saveOperationSearch(userId: string, criteria: OperationSearchCriteria) {
  currentSearch = { userId, criteria };
  try {
    sessionStorage.setItem(`availo.operation-search.${userId}`, JSON.stringify(criteria));
  } catch {
    // Keep navigation working in the current page runtime when storage is disabled.
  }
}

export function readOperationSearch(userId: string): OperationSearchCriteria | null {
  if (typeof window === "undefined") return null;
  if (currentSearch?.userId === userId) return currentSearch.criteria;
  try {
    const stored = sessionStorage.getItem(`availo.operation-search.${userId}`);
    return stored ? JSON.parse(stored) as OperationSearchCriteria : null;
  } catch {
    return null;
  }
}

export function searchCategoryIds(rootId: string, categories: { id: string; parentId: string | null }[]) {
  const found = new Set<string>();
  const pending = rootId ? [rootId] : [];
  for (const id of pending) {
    if (found.has(id)) continue;
    found.add(id);
    for (const category of categories) {
      if (category.parentId === id) pending.push(category.id);
    }
  }
  return found;
}

export function searchDateShortcut(today: string, months: number, previous = false) {
  const endMonth = previous ? shiftAnchor("month", today, -1, 1).slice(0, 7) : today.slice(0, 7);
  const start = shiftAnchor("month", `${endMonth}-01`, 1 - months, 1).slice(0, 10);
  const [year, month] = endMonth.split("-").map(Number);
  return { start, end: `${endMonth}-${daysInMonth(year, month)}` };
}

export function searchAmountCents(value: string) {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d{0,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

type SearchableOperation = {
  date: string;
  amountCents: number;
  accountId: string;
  categoryId: string | null;
  text: string;
};

export function operationMatchesSearch(row: SearchableOperation, filters: {
  query: string;
  start: string;
  end: string;
  accountId: string;
  categories: ReadonlySet<string>;
  direction: "all" | "expense" | "income";
  min: number | null;
  max: number | null;
}) {
  if (filters.query && !row.text.includes(filters.query)) return false;
  if ((filters.start && row.date < filters.start) || (filters.end && row.date > filters.end)) return false;
  if (filters.accountId && row.accountId !== filters.accountId) return false;
  if (filters.categories.size && (!row.categoryId || !filters.categories.has(row.categoryId))) return false;
  if (filters.direction === "expense" && row.amountCents >= 0) return false;
  if (filters.direction === "income" && row.amountCents <= 0) return false;
  const amount = Math.abs(row.amountCents);
  return (filters.min === null || amount >= filters.min) && (filters.max === null || amount <= filters.max);
}
