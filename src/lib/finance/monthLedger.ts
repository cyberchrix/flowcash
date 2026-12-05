import { SpendingTransaction, totalsFor } from "@/lib/finance/spending";

export type MonthLedgerRow = {
  month: string;
  incomeCents: number;
  spentCents: number;
  netCents: number;
};

export type MonthLedger = {
  rows: MonthLedgerRow[];
  incomeCents: number;
  spentCents: number;
  netCents: number;
  best: MonthLedgerRow;
  worst: MonthLedgerRow;
  averageCents: number;
  change: { cents: number; from: string; to: string } | null;
};

/** Income, spending and cash flow for each month, plus the headline comparisons. */
export function monthLedger(input: {
  months: string[];
  transactions: SpendingTransaction[];
  currency: string;
  monthOf: (date: string) => string;
}): MonthLedger | null {
  if (input.months.length === 0) return null;
  const rows = input.months.map((month) => {
    const totals = totalsFor(
      input.transactions.filter((transaction) => input.monthOf(transaction.date) === month),
      input.currency,
    );
    return {
      month,
      incomeCents: totals.income,
      spentCents: totals.netSpend,
      netCents: totals.cashFlow,
    };
  });
  const incomeCents = rows.reduce((sum, row) => sum + row.incomeCents, 0);
  const spentCents = rows.reduce((sum, row) => sum + row.spentCents, 0);
  const netCents = rows.reduce((sum, row) => sum + row.netCents, 0);
  const best = rows.reduce((chosen, row) => (row.netCents > chosen.netCents ? row : chosen));
  const worst = rows.reduce((chosen, row) => (row.netCents < chosen.netCents ? row : chosen));
  let change: MonthLedger["change"] = null;
  for (let index = 1; index < rows.length; index += 1) {
    const cents = rows[index].netCents - rows[index - 1].netCents;
    if (!change || Math.abs(cents) > Math.abs(change.cents)) {
      change = { cents, from: rows[index - 1].month, to: rows[index].month };
    }
  }
  return {
    rows,
    incomeCents,
    spentCents,
    netCents,
    best,
    worst,
    averageCents: Math.round(netCents / rows.length),
    change,
  };
}
