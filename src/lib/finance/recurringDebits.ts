import { getDayOfMonth } from "@/lib/date";
import { isVariableExpenseLabel } from "@/lib/transactions/categoryNames";
import { normalizeMerchant } from "@/lib/transactions/normalize";
import { displayMerchant } from "@/lib/transactions/suggestCategory";
import { daysInMonth, inclusiveDays, monthsBetween } from "./period";

export type PostedOperation = {
  id: string;
  transaction_date: string;
  amount_cents: number | string;
  kind: string;
  category_id?: string | null;
  currency?: string | null;
  bank_category?: string | null;
  bank_subcategory?: string | null;
  operation_label?: string | null;
  full_label: string;
  categories?: { name: string } | null;
};

const DEBIT = /\b(?:PRELEVEMENT|PRELEVMT|PREL|PRLV|DIRECT DEBIT|SEPA DEBIT)\b/;
const PAYMENT_INTERMEDIARY = /^(?:PAYPAL|STRIPE|SUMUP|ZETTLE)(?: |$)/;

export function debitMandate(label: string) {
  return label.toUpperCase().match(/\b(?:RUM|(?:REF(?:ERENCE)?\.?\s+(?:DU\s+)?)?MANDAT)(?:\s*[:=]\s*|\s+)([A-Z0-9][A-Z0-9./_-]{3,})\b/)?.[1] ?? null;
}

export function billingDaysMatch(left: number, right: number) {
  return Math.abs(left - right) <= 5;
}

export function groupByBillingDay<T extends { date: string }>(rows: T[]) {
  const groups: { day: number; rows: T[] }[] = [];
  for (const row of [...rows].sort((a, b) => b.date.localeCompare(a.date))) {
    const day = getDayOfMonth(row.date);
    const group = groups.find((candidate) => billingDaysMatch(candidate.day, day));
    if (group) group.rows.push(row);
    else groups.push({ day, rows: [row] });
  }
  return groups.map(({ rows }) => rows);
}

export function recurringPaymentMerchant(row: PostedOperation) {
  const full = normalizeMerchant(row.full_label);
  const simplified = normalizeMerchant(row.operation_label ?? "");
  const directDebit = DEBIT.test(full) || DEBIT.test(simplified) || DEBIT.test(normalizeMerchant(row.bank_category ?? ""));
  if (!directDebit) return { label: displayMerchant(row.full_label), directDebit };
  const structured = /^(PRELEVEMENT|PRLV) EUROPEEN (?:\d+ )?DE /.test(full);
  const readable = !structured && simplified && !DEBIT.test(simplified) ? simplified : full;
  const name = readable
    .replace(/^(?:(?:PRELEVEMENT|PRELEVMT|PREL|PRLV)(?: EUROPEEN| SEPA)?|DIRECT DEBIT|SEPA DEBIT)(?: \d+)*(?: DE)?\b\s*/, "")
    .split(/\b(?:ID|ICS|REF|REFERENCE|RUM|MANDAT|MOTIF)\b/, 1)[0].trim()
    .replace(/(?:\s+(?:SA|SAS|SARL|SCA|SCS|EURL))+$/, "").trim();
  return { label: name ? displayMerchant(name) : "", directDebit };
}

function nearMonthEnd(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return daysInMonth(year, month) - day <= 1;
}

export function detectRecurringDebits(rows: PostedOperation[], today: string) {
  const groups = new Map<string, { id: string; label: string; date: string; amountCents: number; directDebit: boolean; categoryId: string | null }[]>();
  for (const row of rows) {
    const amountCents = -Number(row.amount_cents);
    if (row.kind !== "expense" || amountCents <= 0 || !Number.isSafeInteger(amountCents)
      || (row.currency || "EUR") !== "EUR" || row.transaction_date > today) continue;
    if ([row.bank_category, row.bank_subcategory, row.categories?.name].some((name) => name && isVariableExpenseLabel(name))) continue;
    const { label, directDebit } = recurringPaymentMerchant(row);
    const merchantKey = normalizeMerchant(label);
    const mandate = directDebit ? debitMandate(row.full_label) : null;
    const key = `${mandate ? `mandate|${mandate}` : `merchant|${merchantKey}`}|${amountCents}`;
    if (merchantKey.length < 3 || /^(?:CARD PAYMENT|SEPA|PRLV|PRELEVEMENT|DIRECT DEBIT)$/.test(merchantKey)
      || PAYMENT_INTERMEDIARY.test(merchantKey) || isVariableExpenseLabel(label)) continue;
    const group = groups.get(key) ?? [];
    group.push({ id: row.id, label, date: row.transaction_date, amountCents, directDebit, categoryId: row.category_id ?? null });
    groups.set(key, group);
  }

  return [...groups].flatMap(([key, series]) => groupByBillingDay(series).flatMap((group) => {
    const [latest, previous, older, fourth] = group;
    if (!previous) return [];
    const interval = monthsBetween(previous.date, latest.date);
    if (![1, 2, 3, 4, 6, 12].includes(interval) || inclusiveDays(latest.date, today) > interval * 31 + 15) return [];
    const matches = (earlier: typeof latest, later: typeof latest) =>
      monthsBetween(earlier.date, later.date) === interval && earlier.amountCents === later.amountCents
      && Math.abs(getDayOfMonth(earlier.date) - getDayOfMonth(later.date)) <= 6;
    if (!matches(previous, latest) || older?.date.startsWith(previous.date.slice(0, 7))) return [];
    const needsThird = interval < 6 && (!latest.directDebit || !previous.directDebit);
    if (needsThird && (!older || !matches(older, previous) || fourth?.date.startsWith(older.date.slice(0, 7)))) return [];
    const day = nearMonthEnd(latest.date) && nearMonthEnd(previous.date) ? 31
      : Math.min(...group.map(({ date }) => getDayOfMonth(date)));
    const sourceId = group[group.length - 1].id;
    const aliases = [...new Set(group.map(({ label }) => label))];
    const identity = key.startsWith("mandate|") ? `mandate|${sourceId}` : `merchant|${normalizeMerchant(latest.label)}`;
    return [{
      key: `${identity}|${latest.amountCents}|${day}|${interval}`, label: latest.label, aliases,
      amountCents: latest.amountCents, day, sourceId,
      operationIds: group.map(({ id }) => id),
      categoryId: latest.categoryId ?? previous.categoryId ?? (needsThird ? older?.categoryId : null) ?? null,
      interval, anchorMonth: `${latest.date.slice(0, 7)}-01`,
    }];
  }));
}
