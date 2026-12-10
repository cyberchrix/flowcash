import { isVariableExpenseLabel } from "@/lib/transactions/categoryNames";
import { getDayOfMonth } from "@/lib/date";
import { normalizeMerchant } from "@/lib/transactions/normalize";
import { billingDaysMatch, debitMandate, groupByBillingDay, recurringPaymentMerchant, type PostedOperation } from "./recurringDebits";
import { monthsBetween } from "./period";

export type RecurringBillSuggestion = {
  label: string;
  amountCents: number;
  lastDate: string;
  intervalMonths: number | null;
  categoryId: string | null;
};

type Candidate = {
  label: string;
  payments: { date: string; cents: number; categoryId: string | null }[];
};

export type ExistingBill = { label: string; matchPattern?: string | null; amountCents: number; day: number };

function spansMonths(payments: Candidate["payments"]) {
  return new Set(payments.map(({ date }) => date.slice(0, 7))).size >= 2;
}

export function recurringBillCandidates(
  rows: PostedOperation[],
  existingBills: ExistingBill[],
): Candidate[] {
  const groups = new Map<string, Candidate & { aliases: Set<string>; intermediary: boolean; latest: string }>();
  for (const row of rows) {
    const cents = -Number(row.amount_cents);
    if (row.kind !== "expense" || (row.currency || "EUR") !== "EUR" || !Number.isSafeInteger(cents) || cents <= 0) continue;
    if ([row.bank_category, row.bank_subcategory, row.categories?.name].some((name) => name && isVariableExpenseLabel(name))) continue;

    const { label, directDebit } = recurringPaymentMerchant({
      ...row,
      full_label: redactPaymentReferences(row.full_label),
      operation_label: redactPaymentReferences(row.operation_label ?? ""),
    });
    const sanitized = label.slice(0, 80);
    const merchantKey = normalizeMerchant(sanitized);
    if (merchantKey.length < 3 || /^(?:CARD PAYMENT|STRIPE|SUMUP|ZETTLE)(?: |$)/.test(merchantKey)
      || isVariableExpenseLabel(sanitized)) continue;
    const intermediary = /^PAYPAL(?: |$)/.test(merchantKey);
    const mandate = directDebit ? debitMandate(row.full_label) : null;
    const key = mandate ? `mandate|${mandate}` : intermediary ? "PAYPAL" : merchantKey;
    const candidate = groups.get(key) ?? {
      label: intermediary ? "PayPal" : sanitized,
      payments: [], aliases: new Set<string>(), intermediary, latest: row.transaction_date,
    };
    if (row.transaction_date > candidate.latest && !intermediary) {
      candidate.latest = row.transaction_date;
      candidate.label = sanitized;
    }
    candidate.aliases.add(intermediary ? "PAYPAL" : merchantKey);
    candidate.payments.push({ date: row.transaction_date, cents, categoryId: row.category_id ?? null });
    groups.set(key, candidate);
  }

  return [...groups.values()].flatMap(({ label, payments, aliases, intermediary }) => groupByBillingDay(payments).flatMap((lane) => {
    const byAmount = new Map<number, Candidate["payments"]>();
    for (const payment of lane) {
      const amounts = byAmount.get(payment.cents) ?? [];
      amounts.push(payment);
      byAmount.set(payment.cents, amounts);
    }
    const stable = [...byAmount.values()].filter(spansMonths);
    const stableAmounts = new Set(stable.map((series) => series[0].cents));
    const remaining = lane.filter(({ cents }) => !stableAmounts.has(cents));
    const series = !intermediary && stable.length < 2 && spansMonths(remaining) ? [lane] : stable;
    return series.filter(([latest]) => !existingBills.some((bill) =>
      [bill.label, ...(bill.matchPattern ?? "").split("\n")].some((name) => aliases.has(normalizeMerchant(name)))
      && bill.amountCents === latest.cents && billingDaysMatch(bill.day, getDayOfMonth(latest.date))))
      .map((observations) => ({ label, payments: observations.slice(0, 8) }));
  }))
    .sort((a, b) => b.payments[0].date.localeCompare(a.payments[0].date))
    .slice(0, 60);
}

function redactPaymentReferences(label: string) {
  return label
    .replace(/\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]){11,30}\b/gi, " ")
    .replace(/\b\S+@\S+\.\S+\b/g, " ")
    .replace(/\b\d{5,}\b/g, " ");
}

export function readRecurringBillSuggestions(payload: unknown, candidates: Candidate[]): RecurringBillSuggestion[] {
  if (!payload || typeof payload !== "object" || !("indices" in payload) || !Array.isArray(payload.indices)) return [];
  return [...new Set(payload.indices)]
    .filter((index): index is number => Number.isInteger(index) && index >= 0 && index < candidates.length)
    .slice(0, 20)
    .map((index) => {
      const { label, payments } = candidates[index];
      const gaps = payments.slice(1).map((payment, offset) => monthsBetween(payment.date, payments[offset].date));
      const [interval] = gaps;
      const intervalMonths = [1, 2, 3, 4, 6, 12].includes(interval) && gaps.every((gap) => gap === interval)
        ? interval : null;
      return {
        label,
        amountCents: payments[0].cents,
        lastDate: payments[0].date,
        intervalMonths,
        categoryId: payments.find(({ categoryId }) => categoryId)?.categoryId ?? null,
      };
    });
}
