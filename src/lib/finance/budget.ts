import { DateRange, daysInMonth, formatISODate, inclusiveDays, monthMatchesRecurrence, monthRange, monthsTouched, overlaps, parseISODate } from "./period";

export type BudgetStatus = "on_track" | "at_risk" | "over" | "none";

export type MonthBudget = {
  month: string;
  amountCents: number;
  active: boolean;
  forecast: "variable" | "fixed";
};

export function legacyVariableLimits(expenses: {
  category_id: string | null;
  expense_type?: string | null;
  currency?: string | null;
  active?: boolean | null;
  amount: number | string;
}[], currency: string) {
  const amounts = new Map<string, number>();
  for (const row of expenses) {
    if (row.expense_type !== "variable" || row.active === false || !row.category_id || (row.currency || "EUR") !== currency) continue;
    const cents = Math.round(Number(row.amount) * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0) continue;
    amounts.set(row.category_id, (amounts.get(row.category_id) ?? 0) + cents);
  }
  return [...amounts].map(([categoryId, amountCents]) => ({ categoryId, amountCents }));
}

export function budgetForMonth<T extends MonthBudget>(budgets: T[], month: string): T | null {
  let first: T | undefined;
  let latest: T | undefined;
  for (const budget of budgets) {
    if (!first || budget.month < first.month) first = budget;
    if (budget.month <= month && (!latest || budget.month > latest.month)) latest = budget;
  }
  const budget = latest ?? first;
  return budget?.active ? budget : null;
}

function prorateBudgetMonth(amountCents: number, month: string, range: DateRange) {
  const date = parseISODate(month);
  const full = monthRange(date.getUTCFullYear(), date.getUTCMonth() + 1);
  const overlap = overlaps(range, full);
  const overlapDays = overlap ? inclusiveDays(overlap.start, overlap.end) : 0;
  const monthDays = daysInMonth(date.getUTCFullYear(), date.getUTCMonth() + 1);
  return { cents: Math.round(amountCents * overlapDays / monthDays), prorated: overlapDays !== monthDays };
}

export function proratedAllowance(budgets: MonthBudget[], range: DateRange): { cents: number; prorated: boolean } {
  let cents = 0;
  let prorated = false;
  for (const month of monthsTouched(range)) {
    const budget = budgetForMonth(budgets, month);
    if (!budget) continue;
    const allowance = prorateBudgetMonth(budget.amountCents, month, range);
    prorated ||= allowance.prorated;
    cents += allowance.cents;
  }
  return { cents, prorated };
}

export function categoryAllowanceCents(
  budgets: (MonthBudget & { categoryId: string })[],
  range: DateRange,
  parentById: ReadonlyMap<string, string | null>,
) {
  const grouped = new Map<string, MonthBudget[]>();
  for (const budget of budgets) {
    if (!parentById.has(budget.categoryId)) continue;
    const categoryBudgets = grouped.get(budget.categoryId) ?? [];
    categoryBudgets.push(budget);
    grouped.set(budget.categoryId, categoryBudgets);
  }
  let total = 0;
  const months = monthsTouched(range);
  for (const [id, categoryBudgets] of grouped) {
    const parentId = parentById.get(id);
    const parentBudgets = parentId ? grouped.get(parentId) ?? [] : [];
    for (const month of months) {
      const budget = budgetForMonth(categoryBudgets, month);
      if (budget && !budgetForMonth(parentBudgets, month)) {
        total += prorateBudgetMonth(budget.amountCents, month, range).cents;
      }
    }
  }
  return total;
}

export function consumedPercent(spentCents: number, budgetCents: number | null): number | null {
  if (budgetCents == null || budgetCents === 0) return null;
  return Math.round((spentCents / budgetCents) * 1000) / 10;
}

export function budgetStatus(
  spentCents: number,
  budgetCents: number | null,
  elapsedRatio: number
): BudgetStatus {
  if (budgetCents == null) return "none";
  if (budgetCents === 0) return spentCents > 0 ? "over" : "on_track";
  if (spentCents > budgetCents) return "over";
  const used = spentCents / budgetCents;
  if (used >= 0.9 || used > elapsedRatio + 0.1) return "at_risk";
  return "on_track";
}

export type PlannedCharge = {
  categoryId: string | null;
  amountCents: number;
  type: "fixed_recurring" | "fixed_once" | "variable";
  active: boolean;
  day: number;
  onceMonth: string | null;
  recurrenceMonths?: number;
  recurrenceAnchor?: string | null;
  label?: string;
  matchPattern?: string | null;
  matchMode?: string | null;
};

function dueDate(year: number, month: number, day: number): string {
  const clamped = Math.min(Math.max(day, 1), daysInMonth(year, month));
  return formatISODate(new Date(Date.UTC(year, month - 1, clamped)));
}

function dueDatesInRange(charge: PlannedCharge, range: DateRange): string[] {
  const dues: string[] = [];
  for (const month of monthsTouched(range)) {
    if (charge.type === "fixed_once" && charge.onceMonth !== month) continue;
    if (charge.type === "fixed_recurring" && !monthMatchesRecurrence(month, charge.recurrenceMonths, charge.recurrenceAnchor)) continue;
    const date = parseISODate(month);
    const due = dueDate(date.getUTCFullYear(), date.getUTCMonth() + 1, charge.day);
    if (due < range.start || due > range.end) continue;
    dues.push(due);
  }
  // A salary month can touch two calendar months. A monthly debit happens once,
  // on the first date after the salary, not again before the next one.
  if (charge.type !== "fixed_once" && (charge.recurrenceMonths ?? 1) === 1 && dues.length > 1) return [dues[0]];
  return dues;
}

/** Fixed expense amounts whose due date falls in the range. Variable expenses are excluded. */
export function fixedPlannedCents(
  charges: PlannedCharge[],
  range: DateRange
): { cents: number; byCategory: Map<string, number> } {
  const byCategory = new Map<string, number>();
  let cents = 0;
  for (const charge of charges) {
    if (!charge.active || charge.type === "variable" || charge.amountCents <= 0) continue;
    const occurrences = dueDatesInRange(charge, range).length;
    cents += charge.amountCents * occurrences;
    if (charge.categoryId && occurrences > 0) {
      byCategory.set(charge.categoryId, (byCategory.get(charge.categoryId) ?? 0) + charge.amountCents * occurrences);
    }
  }
  return { cents, byCategory };
}

export type UpcomingCharge = { label: string; amountCents: number; due: string; categoryId: string | null };
export type PostedCharge = UpcomingCharge & { postedDate: string; postedCents: number };
type PostedDebit = { date: string; amountCents: number; kind: string; categoryId: string | null; merchant: string };

function foldText(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function nameTokens(value: string) {
  return foldText(value).split(/[^a-z0-9]+/).filter((token) => token.length >= 4);
}

/** Bank labels often pluralize or drop the personal suffix ("LOCATIONS PC" vs "Location PC Chris"). */
function nameMatches(needle: string, merchant: string) {
  const folded = foldText(needle).trim();
  if (/^[a-z]{3}$/.test(folded)) return merchant.split(/[^a-z0-9]+/).includes(folded);
  if (folded.length >= 4 && merchant.includes(folded)) return true;
  const words = nameTokens(folded);
  if (words.length === 0) return false;
  const hits = words.filter((word) => merchant.includes(word));
  if (hits.length === 0) return false;
  if (hits.length >= Math.ceil(words.length / 2)) return true;
  const longest = words.reduce((best, word) => (word.length >= best.length ? word : best));
  return hits.includes(longest);
}

function shiftIsoDate(date: string, days: number): string {
  const parsed = parseISODate(date);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return formatISODate(parsed);
}

/** A weekend debit is taken on the next Monday. */
export function nextBusinessDay(date: string) {
  const day = parseISODate(date).getUTCDay();
  if (day === 6) return shiftIsoDate(date, 2);
  if (day === 0) return shiftIsoDate(date, 1);
  return date;
}

/**
 * Fixed charges still reserved until the next payday. A charge stays listed until a
 * matching debit hits the statement, even when its due date is already past. A
 * weekend due moves to Monday; if that Monday falls after the period end (the day
 * before payday), the charge belongs to the next salary period.
 */
export function upcomingFixedCharges(
  charges: PlannedCharge[],
  range: DateRange,
  today: string,
  posted: PostedDebit[],
): UpcomingCharge[] {
  return fixedChargeStatus(charges, range, posted).upcoming;
}

export function fixedChargeStatus(charges: PlannedCharge[], range: DateRange, posted: PostedDebit[]) {
  const upcoming: UpcomingCharge[] = [];
  const paid: PostedCharge[] = [];
  const claimed = new Set<number>();
  for (const charge of charges) {
    if (!charge.active || charge.type === "variable" || charge.amountCents <= 0) continue;
    for (const due of dueDatesInRange(charge, range)) {
      const debit = nextBusinessDay(due);
      if (debit < range.start || debit > range.end) continue;
      const occurrence = { label: charge.label?.trim() || "Planned expense", amountCents: charge.amountCents, due: debit, categoryId: charge.categoryId };
      const index = matchingDebitIndex(charge, due, posted, claimed);
      if (index < 0) {
        upcoming.push(occurrence);
      } else {
        claimed.add(index);
        paid.push({ ...occurrence, postedDate: posted[index].date, postedCents: -posted[index].amountCents });
      }
    }
  }
  upcoming.sort((left, right) => left.due.localeCompare(right.due) || left.label.localeCompare(right.label));
  paid.sort((left, right) => left.postedDate.localeCompare(right.postedDate) || left.label.localeCompare(right.label));
  return { upcoming, paid, matchedPostedIndices: claimed };
}

function matchingDebitIndex(
  charge: PlannedCharge,
  due: string,
  posted: PostedDebit[],
  claimed: ReadonlySet<number>,
) {
  const label = charge.label ?? "";
  const pattern = charge.matchPattern ?? "";
  const tolerance = Math.max(100, Math.round(charge.amountCents * 0.05));
  const debit = nextBusinessDay(due);
  const earliest = shiftIsoDate(due, -7);
  const latest = shiftIsoDate(debit, 7);
  let bestIndex = -1;
  let bestAmountDifference = Infinity;
  let bestDateDifference = Infinity;
  for (const [index, transaction] of posted.entries()) {
    if (claimed.has(index)) continue;
    if (transaction.kind !== "expense" || transaction.amountCents >= 0) continue;
    if (transaction.date < earliest || transaction.date > latest) continue;
    const amountDifference = Math.abs(-transaction.amountCents - charge.amountCents);
    if (amountDifference > tolerance) continue;
    const merchant = foldText(transaction.merchant);
    const named = [...pattern.split("\n"), label].some((alias) => nameMatches(alias, merchant));
    const categorized = Boolean(charge.matchMode !== "merchant" && charge.categoryId && transaction.categoryId === charge.categoryId);
    if (!named && !categorized) continue;
    const dateDifference = Math.abs(inclusiveDays(debit, transaction.date) - 1);
    if (amountDifference < bestAmountDifference || (amountDifference === bestAmountDifference && dateDifference < bestDateDifference)) {
      bestIndex = index;
      bestAmountDifference = amountDifference;
      bestDateDifference = dateDifference;
    }
  }
  return bestIndex;
}

export function statusLabel(status: BudgetStatus): string {
  if (status === "on_track") return "On track";
  if (status === "at_risk") return "At risk";
  if (status === "over") return "Over budget";
  return "No budget configured";
}
