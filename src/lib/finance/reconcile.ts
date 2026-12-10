import { daysInMonth, formatISODate, monthMatchesRecurrence, parseISODate } from "./period";
import { SpendingTransaction } from "./spending";

export type ExpenseType = "fixed_recurring" | "fixed_once" | "variable";
export type MatchMode = "merchant" | "category" | "manual" | "none";
export type ExpenseStatus =
  | "pending"
  | "partially_paid"
  | "paid"
  | "overdue"
  | "over_budget"
  | "within_budget"
  | "unmatched";

export type PlannedExpense = {
  id: string;
  type: ExpenseType;
  amountCents: number;
  categoryId: string | null;
  day: number;
  active: boolean;
  matchMode: MatchMode;
  matchPattern: string | null;
  amountToleranceCents: number;
  dateToleranceDays: number;
  currency: string;
  onceMonth: string | null;
  recurrenceMonths?: number;
  recurrenceAnchor?: string | null;
  /** Variable envelope: actual is the category spend, not one debit. */
  variable?: boolean;
};

export type LinkDraft = {
  expenseId: string;
  transactionId: string;
  allocatedCents: number;
  status: "suggested" | "confirmed";
};

function expectedDate(month: string, day: number): string {
  const date = parseISODate(month);
  const last = daysInMonth(date.getUTCFullYear(), date.getUTCMonth() + 1);
  return formatISODate(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), Math.min(day, last))));
}

export function plannedOccurrence(expense: PlannedExpense, month: string) {
  if (!expense.active) return null;
  if (expense.type === "variable") return null;
  if (expense.type === "fixed_once" && expense.onceMonth !== month) return null;
  if (expense.type === "fixed_recurring" && !monthMatchesRecurrence(month, expense.recurrenceMonths, expense.recurrenceAnchor)) return null;
  return {
    expenseId: expense.id,
    month,
    plannedCents: expense.amountCents,
    expectedDate: expectedDate(month, expense.day),
  };
}

function daysApart(a: string, b: string): number {
  return Math.abs(Math.round((parseISODate(a).getTime() - parseISODate(b).getTime()) / 86_400_000));
}

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function postedDebit(expense: PlannedExpense, due: string, transactions: SpendingTransaction[], claimed: Set<string>) {
  const aliases = (expense.matchPattern ?? "").split("\n").map(fold).filter(Boolean);
  const tolerance = Math.max(100, Math.round(expense.amountCents * 0.05));
  let best: SpendingTransaction | null = null;
  let bestScore = Infinity;
  for (const transaction of transactions) {
    if (claimed.has(transaction.id) || transaction.kind !== "expense" || transaction.amountCents >= 0) continue;
    if (transaction.currency !== expense.currency) continue;
    const amount = Math.abs(transaction.amountCents);
    if (Math.abs(amount - expense.amountCents) > tolerance) continue;
    const merchant = fold(transaction.merchant);
    const byName = aliases.some((label) => label.length >= 4 ? merchant.includes(label)
      : /^[a-z]{3}$/.test(label) && merchant.split(/[^a-z0-9]+/).includes(label));
    const byCategory = Boolean(
      expense.matchMode !== "merchant" && expense.categoryId && transaction.categoryId === expense.categoryId && daysApart(transaction.date, due) <= 7,
    );
    if (!byName && !byCategory) continue;
    const score = daysApart(transaction.date, due) + (byName ? 0 : 3);
    if (score < bestScore) {
      best = transaction;
      bestScore = score;
    }
  }
  return best;
}

function firstDue(expense: PlannedExpense, range: { start: string; end: string }): string | null {
  if (expense.type === "fixed_once") {
    const occurrence = plannedOccurrence(expense, expense.onceMonth ?? `${range.start.slice(0, 7)}-01`);
    if (!occurrence || occurrence.expectedDate < range.start || occurrence.expectedDate > range.end) return null;
    return occurrence.expectedDate;
  }
  const dates: string[] = [];
  let cursor = range.start.slice(0, 7);
  const endMonth = range.end.slice(0, 7);
  while (cursor <= endMonth) {
    const occurrence = plannedOccurrence({ ...expense, type: "fixed_recurring" }, `${cursor}-01`);
    if (occurrence && occurrence.expectedDate >= range.start && occurrence.expectedDate <= range.end) dates.push(occurrence.expectedDate);
    const [year, month] = cursor.split("-").map(Number);
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    cursor = `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
  }
  return dates[0] ?? null;
}

/** Planned amounts on this screen, and the debits that actually match them. */
export function planSummary(
  expenses: PlannedExpense[],
  transactions: SpendingTransaction[],
  range: { start: string; end: string },
) {
  const claimed = new Set<string>();
  const variableCategories = new Set<string>();
  const byExpense: Record<string, number> = {};
  let planned = 0;
  let actual = 0;
  let fixedPlanned = 0;
  let fixedActual = 0;
  let variablePlanned = 0;
  let variableActual = 0;

  for (const expense of expenses) {
    if (!expense.active) continue;
    const variable = expense.variable || expense.type === "variable";
    const due = variable ? null : firstDue(expense, range);
    if (!variable && !due) continue;
    planned += expense.amountCents;
    if (variable) variablePlanned += expense.amountCents;
    else fixedPlanned += expense.amountCents;
    if (variable) {
      const key = expense.categoryId ?? expense.id;
      if (variableCategories.has(key)) {
        byExpense[expense.id] = 0;
        continue;
      }
      variableCategories.add(key);
      const cents = transactions
        .filter((transaction) => transaction.kind === "expense" && transaction.categoryId === expense.categoryId)
        .reduce((sum, transaction) => sum + Math.max(-transaction.amountCents, 0), 0);
      byExpense[expense.id] = cents;
      actual += cents;
      variableActual += cents;
      continue;
    }
    const match = postedDebit(expense, due!, transactions, claimed);
    const cents = match ? Math.abs(match.amountCents) : 0;
    if (match) claimed.add(match.id);
    byExpense[expense.id] = cents;
    actual += cents;
    fixedActual += cents;
  }

  return {
    planned,
    actual,
    byExpense,
    fixed: { planned: fixedPlanned, actual: fixedActual },
    variable: { planned: variablePlanned, actual: variableActual },
  };
}

export function suggestLinks(
  expenses: PlannedExpense[],
  transactions: SpendingTransaction[],
  month: string,
  confirmedTransactionIds: Set<string>
): LinkDraft[] {
  const drafts: LinkDraft[] = [];
  const claimed = new Set(confirmedTransactionIds);

  for (const expense of expenses) {
    const occurrence = plannedOccurrence(expense, month);
    if (!occurrence || expense.matchMode === "none" || expense.matchMode === "manual") continue;
    const candidates = transactions.filter((transaction) => {
      if (claimed.has(transaction.id) || transaction.currency !== expense.currency) return false;
      if (transaction.kind === "income") return false;
      if (daysApart(transaction.date, occurrence.expectedDate) > expense.dateToleranceDays) return false;
      const amount = Math.abs(transaction.amountCents);
      const withinAmount = Math.abs(amount - occurrence.plannedCents) <= expense.amountToleranceCents || amount < occurrence.plannedCents;
      if (!withinAmount) return false;
      if (expense.matchMode === "merchant") {
        const merchant = transaction.merchant.toUpperCase();
        return (expense.matchPattern ?? "").toUpperCase().split("\n").some((pattern) => pattern && merchant.includes(pattern));
      }
      return expense.categoryId != null && transaction.categoryId === expense.categoryId;
    });

    const unambiguous =
      candidates.length === 1 &&
      Math.abs(Math.abs(candidates[0].amountCents) - occurrence.plannedCents) <= expense.amountToleranceCents;

    for (const candidate of candidates) {
      drafts.push({
        expenseId: expense.id,
        transactionId: candidate.id,
        allocatedCents: Math.min(Math.abs(candidate.amountCents), occurrence.plannedCents),
        status: unambiguous ? "confirmed" : "suggested",
      });
      if (unambiguous) claimed.add(candidate.id);
    }
  }

  return drafts;
}

export function expenseStatus(input: {
  type: ExpenseType;
  plannedCents: number;
  actualCents: number;
  expectedDate: string | null;
  today: string;
  matched: boolean;
}): ExpenseStatus {
  if (input.type === "variable") {
    if (input.plannedCents <= 0) return "unmatched";
    return input.actualCents > input.plannedCents ? "over_budget" : "within_budget";
  }
  if (!input.matched && input.actualCents === 0) {
    if (input.expectedDate && input.today > input.expectedDate) return "overdue";
    return "pending";
  }
  if (input.actualCents <= 0) return input.matched ? "unmatched" : "pending";
  if (input.actualCents + 1 < input.plannedCents) return "partially_paid";
  return "paid";
}

export function allocationFits(transactionCents: number, alreadyAllocated: number, next: number): boolean {
  return alreadyAllocated + next <= Math.abs(transactionCents);
}
