import { RawBankRow, TransactionKind } from "@/lib/transactions/types";

export type BridgeAccount = {
  id?: number | string;
  name?: string;
  iban?: string | null;
};

export type BridgeTransaction = {
  id?: number | string;
  clean_description?: string | null;
  provider_description?: string | null;
  amount?: number | string;
  date?: string | null;
  booking_date?: string | null;
  transaction_date?: string | null;
  currency_code?: string | null;
  deleted?: boolean;
  operation_type?: string | null;
  account_id?: number | string | null;
  future?: boolean;
};

export function eurosToCents(amount: number) {
  return Math.round(amount * 100);
}

function kindFor(operationType: string | null | undefined, cents: number): TransactionKind {
  if (operationType === "transfer") return "transfer";
  return cents > 0 ? "income" : "expense";
}

export function bridgeToRows(transactions: BridgeTransaction[], accounts: BridgeAccount[]): RawBankRow[] {
  const byId = new Map(accounts.map((account) => [String(account.id), account]));
  const rows: RawBankRow[] = [];
  for (const transaction of transactions) {
    if (transaction.deleted || transaction.future) continue;
    const date = (transaction.transaction_date || transaction.date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const amount = Number(transaction.amount);
    if (!Number.isFinite(amount)) continue;
    const account = byId.get(String(transaction.account_id ?? ""));
    const booking = (transaction.booking_date || "").slice(0, 10);
    const cents = eurosToCents(amount);
    const operationType = (transaction.operation_type || "").trim();
    rows.push({
      transactionDate: date,
      bookingDate: /^\d{4}-\d{2}-\d{2}$/.test(booking) ? booking : null,
      accountNumber: (account?.iban || String(transaction.account_id ?? "")).trim(),
      accountLabel: (account?.name || "").trim(),
      operationLabel: (transaction.clean_description || "").trim(),
      fullLabel: (transaction.provider_description || transaction.clean_description || "Opération").trim(),
      bankCategory: kindFor(operationType, cents) === "transfer" ? "transfer" : operationType,
      bankSubcategory: "",
      amountCents: cents,
      currency: (transaction.currency_code || "EUR").trim() || "EUR",
      pointed: true,
    });
  }
  return rows;
}

export function kindFromBridge(row: RawBankRow): TransactionKind {
  if (row.bankCategory === "transfer") return "transfer";
  return row.amountCents > 0 ? "income" : "expense";
}
