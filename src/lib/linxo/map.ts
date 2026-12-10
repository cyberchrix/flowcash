import type { RawBankRow } from "@/lib/transactions/types";

export type LinxoAccount = { id: string; name: string };
export type LinxoTransaction = {
  id: string;
  account_id: string;
  booking_date: string;
  transaction_date?: string;
  amount: { amount: number; currency: string };
  status?: string;
  deleted?: boolean;
  remittance_information?: string[];
  enrichments?: { type?: string; cleaned_label?: string; display_label?: string };
};

function dateOnly(value: string | undefined) {
  const date = value?.slice(0, 10);
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

export function linxoToRows(transactions: LinxoTransaction[], accounts: LinxoAccount[]): RawBankRow[] {
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const seen = new Set<string>();
  const rows: RawBankRow[] = [];
  for (const transaction of transactions) {
    if (transaction.deleted || (transaction.status && transaction.status !== "BOOKED")) continue;
    const account = accountById.get(transaction.account_id);
    const bookingDate = dateOnly(transaction.booking_date);
    const transactionDate = dateOnly(transaction.transaction_date) ?? bookingDate;
    const { amount, currency } = transaction.amount;
    if (!account || !bookingDate || !transactionDate || !Number.isFinite(amount) || !/^[A-Z]{3}$/.test(currency)) continue;

    const key = `${account.id}:\0${transaction.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const fullLabel = transaction.remittance_information?.join(" ").trim()
      || transaction.enrichments?.cleaned_label?.trim() || "Linxo";
    rows.push({
      transactionDate,
      bookingDate,
      accountNumber: `linxo-sandbox:${account.id}`,
      accountLabel: `Linxo Sandbox · ${account.name}`,
      operationLabel: transaction.enrichments?.display_label?.trim() || fullLabel,
      fullLabel,
      bankCategory: transaction.enrichments?.type === "INTERNAL_TRANSFER" ? "transfer" : "",
      bankSubcategory: "",
      amountCents: Math.sign(amount) * Math.round(Math.abs(amount) * 100),
      currency,
      pointed: true,
    });
  }
  return rows;
}
