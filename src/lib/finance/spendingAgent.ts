import { incomeCategoryIds } from "@/lib/transactions/bankCategories";
import { categoryDisplayName } from "@/lib/transactions/categoryNames";
import { displayMerchant } from "@/lib/transactions/suggestCategory";
import { type AssistantEvidence, type HistorySource } from "./assistantSource";
import { periodOutlook, type OutlookCategory } from "./periodOutlook";
import type { PlannedCharge } from "./budget";
import { isSalaryIncome, paydaysFromSalaryDates, transactionMonth, type MonthStart, type PaydayRule } from "./salaryPeriod";
import type { SpendingTransaction } from "./spending";
import type { ForecastBudget } from "./variableForecast";

export type AgentKind = "expense" | "income" | "transfer";

export type AgentOperation = {
  id?: string;
  date: string;
  amountCents: number;
  kind: AgentKind;
  salary: boolean;
  category: string;
  categoryId?: string | null;
  group?: string;
  merchant: string;
};

export type OutlookContext = {
  transactions: SpendingTransaction[];
  charges: PlannedCharge[];
  openings: Record<string, number>;
  categories: OutlookCategory[];
  budgets?: ForecastBudget[];
  applySharedSettings: boolean;
};

type Prepared = AgentOperation & { period: string };

export type AgentLedger = {
  today: string;
  current: string;
  monthStart: MonthStart;
  paydayRule?: PaydayRule | null;
  operations: Prepared[];
  outlook?: OutlookContext;
};

function euros(cents: number) {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(Math.round(cents));
  return `${sign}${(absolute / 100).toFixed(2)}`;
}

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function buildLedger(operations: AgentOperation[], monthStart: MonthStart, today: string, paydayRule?: PaydayRule | null): AgentLedger {
  const validOperations = operations.filter((operation) => /^\d{4}-\d{2}-\d{2}$/.test(operation.date));
  const dates = monthStart === "salary" ? paydaysFromSalaryDates(validOperations.filter((operation) => operation.salary).map((operation) => operation.date), paydayRule) : new Map<string, string>();
  const periodOf = (date: string) => transactionMonth(date, dates, monthStart, paydayRule);
  const prepared = validOperations
    .map((operation) => ({ ...operation, period: periodOf(operation.date) }));
  return { today, current: periodOf(today), monthStart, paydayRule, operations: prepared };
}

function rowsFor(ledger: AgentLedger, period: string) {
  return ledger.operations.filter((operation) => operation.period === period);
}

function netSpend(rows: Prepared[]) {
  let spent = 0;
  let refunds = 0;
  let count = 0;
  for (const row of rows) {
    if (row.kind !== "expense") continue;
    if (row.amountCents < 0) {
      spent += -row.amountCents;
      count += 1;
    } else if (row.amountCents > 0) {
      refunds += row.amountCents;
    }
  }
  return { spentCents: spent - refunds, count };
}

function incomeCents(rows: Prepared[]) {
  return rows.reduce((sum, row) => sum + (row.kind === "income" && row.amountCents > 0 ? row.amountCents : 0), 0);
}

function calendarBound(value: unknown, end: boolean) {
  if (typeof value !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  if (!/^\d{4}-\d{2}$/.test(value)) return null;
  if (!end) return `${value}-01`;
  const [year, month] = value.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${value}-${String(last).padStart(2, "0")}`;
}

function uniqueNames(rows: Prepared[]) {
  return [...new Set(rows.flatMap((operation) => [operation.category, operation.group ?? ""]))].filter((name) => name.length > 0).sort((left, right) => left.localeCompare(right, "fr"));
}

export function categoryCatalog(ledger: AgentLedger) {
  return uniqueNames(ledger.operations);
}

export function incomeCatalog(ledger: AgentLedger) {
  return uniqueNames(ledger.operations.filter((operation) => operation.kind === "income" && operation.amountCents > 0));
}

function matchingOperations(ledger: AgentLedger, query: string, from: string | null, to: string | null) {
  const needle = fold(query);
  return ledger.operations.filter((operation) => {
    if (needle.length < 2 || (from && operation.date < from) || (to && operation.date > to)) return false;
    return fold(`${operation.category} ${operation.group ?? ""} ${operation.merchant}`).includes(needle);
  });
}

function resolvePeriod(ledger: AgentLedger, requested: string) {
  const known = [...new Set(ledger.operations.map((operation) => operation.period))].sort();
  const token = fold(requested || "current");
  if (token === "current" || token === "this" || token === "") return ledger.current;
  if (token === "previous" || token === "last") {
    const earlier = known.filter((period) => period < ledger.current);
    return earlier[earlier.length - 1] ?? null;
  }
  return /^\d{4}-\d{2}$/.test(requested) ? requested : null;
}

function historySource(rows: Prepared[], from: string | null, to: string | null): HistorySource {
  const periods = [...new Set(rows.map((row) => row.period))].sort();
  return {
    from: (from ? from.slice(0, 7) : periods[0]) ?? null,
    to: (to ? to.slice(0, 7) : periods[periods.length - 1]) ?? null,
    categoryIds: [...new Set(rows.map((row) => row.categoryId || "uncategorized"))],
  };
}

function evidenceFor(rows: Prepared[]): AssistantEvidence | null {
  const ids = rows.flatMap((row) => row.id ? [row.id] : []);
  if (!ids.length || ids.length !== rows.length) return null;
  let start = rows[0].date;
  let end = start;
  for (const { date } of rows) {
    if (date < start) start = date;
    if (date > end) end = date;
  }
  return { ids, start, end };
}

function periodSummary(ledger: AgentLedger, period: string) {
  const rows = rowsFor(ledger, period);
  const spend = netSpend(rows);
  const income = incomeCents(rows);
  return {
    period,
    current: period === ledger.current,
    incomeEuros: euros(income),
    spentEuros: euros(spend.spentCents),
    netEuros: euros(income - spend.spentCents),
    expenseCount: spend.count,
    source: { from: period, to: period, categoryIds: [] as string[] },
  };
}

function categoriesFor(rows: Prepared[]) {
  const grouped = new Map<string, { cents: number; count: number }>();
  for (const row of rows) {
    if (row.kind !== "expense" || row.amountCents >= 0) continue;
    const current = grouped.get(row.category) ?? { cents: 0, count: 0 };
    current.cents += -row.amountCents;
    current.count += 1;
    grouped.set(row.category, current);
  }
  return [...grouped.entries()]
    .sort((left, right) => right[1].cents - left[1].cents || left[0].localeCompare(right[0]))
    .slice(0, 8)
    .map(([name, value]) => ({ name, euros: euros(value.cents), count: value.count }));
}

export function runAgentTool(ledger: AgentLedger, name: string, args: Record<string, unknown>) {
  if (name === "period_outlook") {
    const period = resolvePeriod(ledger, typeof args.period === "string" ? args.period : "current");
    if (!ledger.outlook) return { error: "The forecast is not available." };
    if (!period) return { error: "Unknown period. Use YYYY-MM, current, or previous." };
    const outlook = periodOutlook({ ...ledger.outlook, monthStart: ledger.monthStart, paydayRule: ledger.paydayRule, today: ledger.today, period });
    return {
      period: outlook.period,
      current: outlook.current,
      openingEuros: euros(outlook.openingCents),
      incomeEuros: euros(outlook.incomeCents),
      spentEuros: euros(outlook.spentCents),
      upcomingEuros: euros(outlook.upcomingCents),
      variableEuros: euros(outlook.variableCents),
      currentEuros: euros(outlook.currentCents),
      forecastEuros: euros(outlook.forecastCents),
      note: "These match the home balance. Quote them exactly. forecastEuros already subtracts upcoming charges and, for the current period, variable spending still expected.",
      source: { from: outlook.period, to: outlook.period, categoryIds: [] as string[] },
    };
  }

  if (name === "list_periods") {
    const periods = [...new Set(ledger.operations.map((operation) => operation.period))].sort().slice(-8);
    return { today: ledger.today, current: ledger.current, periods: periods.map((period) => periodSummary(ledger, period)) };
  }

  if (name === "period_detail" || name === "top_merchants") {
    const period = resolvePeriod(ledger, typeof args.period === "string" ? args.period : "current");
    if (!period) return { error: "Unknown period. Use YYYY-MM, current, or previous." };
    const rows = rowsFor(ledger, period);
    if (rows.length === 0) return { error: "No operations in that period.", period, current: ledger.current };
    if (name === "period_detail") return {
      ...periodSummary(ledger, period),
      categories: categoriesFor(rows),
      evidence: evidenceFor(rows.filter((row) => row.kind === "expense" || (row.kind === "income" && row.amountCents > 0))),
    };
    const merchants = new Map<string, { cents: number; count: number }>();
    for (const row of rows) {
      if (row.kind !== "expense" || row.amountCents >= 0 || !row.merchant || row.merchant === "Card payment") continue;
      const current = merchants.get(row.merchant) ?? { cents: 0, count: 0 };
      current.cents += -row.amountCents;
      current.count += 1;
      merchants.set(row.merchant, current);
    }
    return {
      period,
      source: { from: period, to: period, categoryIds: [] as string[] },
      evidence: evidenceFor(rows.filter((row) => row.kind === "expense" && row.amountCents < 0 && merchants.has(row.merchant))),
      merchants: [...merchants.entries()]
        .sort((left, right) => right[1].cents - left[1].cents || left[0].localeCompare(right[0]))
        .slice(0, 8)
        .map(([merchant, value]) => ({ merchant, euros: euros(value.cents), count: value.count })),
    };
  }

  if (name === "spending_total" || name === "find_operations") {
    const searchTerm = typeof args.query === "string" ? args.query.trim() : "";
    const query = fold(searchTerm);
    if (query.length < 2) return { error: "Give a word from the merchant or the category." };
    const from = calendarBound(args.from, false);
    const to = calendarBound(args.to, true) ?? ledger.today;
    const period = !from && typeof args.period === "string" && args.period ? resolvePeriod(ledger, args.period) : null;
    const matches = matchingOperations(ledger, query, from, to).filter((operation) => !period || operation.period === period);
    if (matches.length === 0 && !categoryCatalog(ledger).some((name) => fold(name).includes(query))) {
      return { error: "No category uses this word. Call again with query set to one name from categories.", categories: categoryCatalog(ledger) };
    }
    const income = args.basis === "income";
    const bucketOf = (row: Prepared) => !income && period ? period : row.date.slice(0, 7);
    const byPeriod = new Map<string, Prepared[]>();
    for (const row of matches) {
      const key = bucketOf(row);
      const group = byPeriod.get(key) ?? [];
      group.push(row);
      byPeriod.set(key, group);
    }
    const months = [...byPeriod.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([period, group]) => ({ period, cents: income ? incomeCents(group) : netSpend(group).spentCents }))
      .filter((month) => month.cents > 0);
    const includedPeriods = new Set(months.map((month) => month.period));
    const totalCents = months.reduce((sum, month) => sum + month.cents, 0);
    const received = matches.filter((row) => row.kind === "income" && row.amountCents > 0);
    const byCategory = new Map<string, { cents: number; count: number }>();
    for (const row of received) {
      const current = byCategory.get(row.category) ?? { cents: 0, count: 0 };
      current.cents += row.amountCents;
      current.count += 1;
      byCategory.set(row.category, current);
    }
    const counted = income ? received : matches.filter((row) => row.kind === "expense" && includedPeriods.has(bucketOf(row)));
    const evidence = evidenceFor(counted);
    if (evidence && counted.every((row) =>
      fold(row.merchant).includes(query) && !fold(`${row.category} ${row.group ?? ""}`).includes(query)
    )) {
      evidence.merchantQuery = searchTerm;
    }
    const total = {
      query,
      basis: income ? "income" : "spending",
      matchedCategories: uniqueNames(matches),
      from: from ?? matches[0]?.date ?? null,
      to,
      count: income ? received.length : netSpend(matches).count,
      euros: euros(totalCents),
      ...(income ? {
        averageEuros: euros(months.length > 0 ? Math.round(totalCents / months.length) : 0),
        categories: [...byCategory.entries()]
          .sort((left, right) => right[1].cents - left[1].cents || left[0].localeCompare(right[0], "fr"))
          .map(([name, value]) => ({ name, euros: euros(value.cents), count: value.count, averageEuros: euros(Math.round(value.cents / value.count)) })),
      } : {}),
      months: months.map((month) => ({ period: month.period, euros: euros(month.cents) })),
      source: historySource(counted, period ?? from, period ?? to),
      evidence,
    };
    if (name === "spending_total") return total;
    return {
      ...total,
      note: "euros is the complete total. operations is only a sample; do not add the sample.",
      operations: matches.slice(-12).reverse().map((operation) => ({
        date: operation.date,
        period: operation.period,
        merchant: operation.merchant,
        category: operation.category,
        euros: euros(operation.amountCents),
        kind: operation.kind,
      })),
    };
  }

  return { error: "Unknown tool." };
}

type BankCategory = { id: string; name: string; name_en?: string | null; parent_id?: string | null };
type BankRow = {
  id?: string;
  transaction_date: string;
  amount_cents: number;
  kind: AgentKind;
  category_id: string | null;
  normalized_merchant: string;
  full_label: string;
};

export function operationsFromBank(rows: BankRow[], categories: BankCategory[], locale: "fr" | "en"): AgentOperation[] {
  const named = categories.map((category) => ({ id: category.id, name: category.name, nameEn: category.name_en ?? null, parentId: category.parent_id ?? null }));
  const incomeIds = incomeCategoryIds(named);
  const byId = new Map(named.map((category) => [category.id, category]));
  const uncategorized = locale === "fr" ? "Non catégorisé" : "Uncategorized";
  return rows.map((row) => {
    const category = row.category_id ? byId.get(row.category_id) : undefined;
    const parent = category?.parentId ? byId.get(category.parentId) : undefined;
    const label = category ? (locale === "fr" ? category.name : categoryDisplayName(category)) : uncategorized;
    const group = parent ? (locale === "fr" ? parent.name : categoryDisplayName(parent)) : "";
    return {
      id: row.id,
      date: row.transaction_date,
      amountCents: row.amount_cents,
      kind: row.kind,
      salary: isSalaryIncome({ kind: row.kind, merchant: row.normalized_merchant || "", categoryId: row.category_id }, incomeIds),
      category: label.slice(0, 80),
      categoryId: row.category_id,
      group: group.slice(0, 80),
      merchant: displayMerchant(row.full_label || row.normalized_merchant || "").slice(0, 80),
    };
  });
}
