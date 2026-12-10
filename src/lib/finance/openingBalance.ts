import { salaryFetchStart, fundedMonth, isSalaryIncome, paydayByFundedMonth, transactionMonth, MonthStart, type PaydayRule } from "./salaryPeriod";
import { SpendingTransaction, totalsFor } from "./spending";

export type MonthFlow = { incomeCents: number; netSpendCents: number };
export type MonthOpening = { month: string; amountCents: number; accountKey?: string; bankBalanceCents?: number | null };

export function openingFromBankBalance(bankBalanceCents: number, booked: MonthFlow) {
  return bankBalanceCents - booked.incomeCents + booked.netSpendCents;
}

// Account identifiers contain a NUL delimiter, which PostgreSQL text cannot store.
export function openingAccountKey(accountId: string) {
  return accountId ? encodeURIComponent(accountId) : "";
}

export function openingRecordsForAccount(openings: MonthOpening[], accountKey: string, includeLegacy: boolean) {
  const balances = new Map<string, MonthOpening>();
  if (includeLegacy) {
    for (const row of openings) if (!row.accountKey) balances.set(row.month, row);
  }
  if (accountKey) {
    for (const row of openings) if (row.accountKey === accountKey) balances.set(row.month, row);
  }
  return balances;
}

export function importedBankOpening(
  bankBalanceCents: number,
  date: string,
  transactions: SpendingTransaction[],
  salaryCategoryIds: ReadonlySet<string>,
  currency: string,
  monthStart: MonthStart,
  rule?: PaydayRule | null,
): MonthOpening {
  const paydays = paydayByFundedMonth(transactions, salaryCategoryIds, rule);
  const month = transactionMonth(date, paydays, monthStart, rule);
  const { income, netSpend } = totalsFor(
    transactions.filter((row) => transactionMonth(row.date, paydays, monthStart, rule) === month),
    currency,
  );
  return { month, amountCents: openingFromBankBalance(bankBalanceCents, { incomeCents: income, netSpendCents: netSpend }), bankBalanceCents };
}

export function parseOpeningInput(value: string): number | null {
  const trimmed = value.trim().replace(/\s/g, "").replace("€", "").replace(",", ".");
  if (!trimmed) return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw new Error("Enter an amount like -200 or -200,50");
  }
  return Math.round(Number(trimmed) * 100);
}

export function previousMonth(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const previousYear = monthNumber === 1 ? year - 1 : year;
  const previous = monthNumber === 1 ? 12 : monthNumber - 1;
  return `${previousYear}-${String(previous).padStart(2, "0")}`;
}

// November starts from October's own result. Every later month starts from
// the previous salary left, so the balance keeps going without walking back
// through the months before October.
const CARRY_FROM_MONTH = "2026-10";

function hasMonth(
  month: string,
  flows: ReadonlyMap<string, MonthFlow>,
  overrides: ReadonlyMap<string, number>,
) {
  return flows.has(month) || overrides.has(month);
}

function cashCents(month: string, flows: ReadonlyMap<string, MonthFlow>) {
  const flow = flows.get(month) ?? { incomeCents: 0, netSpendCents: 0 };
  return flow.incomeCents - flow.netSpendCents;
}

export function openingBalanceCents(
  month: string,
  flows: ReadonlyMap<string, MonthFlow>,
  overrides: ReadonlyMap<string, number>,
): number {
  const saved = overrides.get(month);
  if (saved != null) return saved;
  const previous = previousMonth(month);
  if (!hasMonth(previous, flows, overrides)) return 0;
  if (previous < CARRY_FROM_MONTH) return (overrides.get(previous) ?? 0) + cashCents(previous, flows);

  let total = 0;
  let cursor = previous;
  while (cursor >= CARRY_FROM_MONTH && hasMonth(cursor, flows, overrides)) {
    const corrected = overrides.get(cursor);
    total += (corrected ?? 0) + cashCents(cursor, flows);
    if (corrected != null) break;
    cursor = previousMonth(cursor);
  }
  return total;
}

export function salaryLeftCents(
  month: string,
  flows: ReadonlyMap<string, MonthFlow>,
  overrides: ReadonlyMap<string, number>,
): number {
  const flow = flows.get(month) ?? { incomeCents: 0, netSpendCents: 0 };
  return openingBalanceCents(month, flows, overrides) + flow.incomeCents - flow.netSpendCents;
}

export function openingHistoryStart(month: string) {
  const previous = previousMonth(month);
  const first = previous < CARRY_FROM_MONTH ? previous : CARRY_FROM_MONTH;
  return salaryFetchStart({ start: `${first}-01`, end: `${first}-01` }, "month");
}

export function fundedMonthKey(
  transaction: { date: string; kind: string; merchant: string; categoryId: string | null },
  salaryCategoryIds: ReadonlySet<string>,
) {
  const lateSalary = isSalaryIncome(transaction, salaryCategoryIds) && Number(transaction.date.slice(8, 10)) >= 25;
  return lateSalary ? fundedMonth(transaction.date) : transaction.date.slice(0, 7);
}

export function monthFlowsFromTransactions(
  transactions: SpendingTransaction[],
  salaryCategoryIds: ReadonlySet<string>,
  currency: string,
  monthStart: MonthStart = "salary",
  rule?: PaydayRule | null,
) {
  const paydays = paydayByFundedMonth(transactions, salaryCategoryIds, rule);
  const grouped = new Map<string, SpendingTransaction[]>();
  for (const transaction of transactions) {
    if (transaction.currency !== currency) continue;
    const key = transactionMonth(transaction.date, paydays, monthStart, rule);
    const rows = grouped.get(key) ?? [];
    rows.push(transaction);
    grouped.set(key, rows);
  }
  const flows = new Map<string, MonthFlow>();
  for (const [month, rows] of grouped) {
    const totals = totalsFor(rows, currency);
    flows.set(month, { incomeCents: totals.income, netSpendCents: totals.netSpend });
  }
  return flows;
}
