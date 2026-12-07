import { DateRange, PeriodUnit, daysInMonth, shiftAnchor } from "./period";
import { nextBusinessDay } from "./budget";

const SALARY_FROM_DAY = 25;
/** Usual gap between payday and the last day of that calendar month. */
export const SALARY_DAYS_BEFORE_MONTH_END = 5;

/** Payday expected late in the month when no salary is on the books yet. */
export type PaydayRule =
  | { kind: "calendar" }
  | { kind: "day" | "before-end"; value: number };

export function readPaydayRule(raw: unknown): PaydayRule | null {
  if (!raw || typeof raw !== "object" || !("kind" in raw)) return null;
  if (raw.kind === "calendar") return { kind: "calendar" };
  if (raw.kind !== "day" && raw.kind !== "before-end") return null;
  if (!("value" in raw) || typeof raw.value !== "number" || !Number.isInteger(raw.value)) return null;
  const min = raw.kind === "day" ? 1 : 0;
  const max = raw.kind === "day" ? 31 : 27;
  return raw.value >= min && raw.value <= max ? { kind: raw.kind, value: raw.value } : null;
}

export function expectedPayday(month: string, rule?: PaydayRule | null): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const last = daysInMonth(year, monthNumber);
  const day = rule?.kind === "day" ? Math.min(last, rule.value) : last - (rule?.kind === "before-end" ? rule.value : SALARY_DAYS_BEFORE_MONTH_END);
  return `${month}-${String(day).padStart(2, "0")}`;
}

export function isSalaryIncome(
  transaction: { kind: string; merchant: string; categoryId: string | null },
  salaryCategoryIds: ReadonlySet<string>
): boolean {
  if (transaction.kind !== "income") return false;
  if (transaction.categoryId && salaryCategoryIds.has(transaction.categoryId)) return true;
  return transaction.merchant.toUpperCase().includes("KINGFISHER");
}

export function fundedMonth(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (day < SALARY_FROM_DAY) return date.slice(0, 7);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
}

export type MonthStart = "salary" | "calendar";

export function monthStartForRule(fallback: MonthStart, rule?: PaydayRule | null): MonthStart {
  return rule ? rule.kind === "calendar" ? "calendar" : "salary" : fallback;
}

export function estimatedPeriodPayday(month: string, rule: PaydayRule): string {
  const payMonth = rule.kind === "before-end" ? shiftAnchor("month", `${month}-01`, -1).slice(0, 7) : month;
  return nextBusinessDay(expectedPayday(payMonth, rule));
}

export function configuredPeriodPayday(paydays: ReadonlyMap<string, string>, month: string, rule?: PaydayRule | null) {
  if (!rule || rule.kind === "calendar") return null;
  return paydays.get(month) ?? estimatedPeriodPayday(month, rule);
}

export function monthPeriodBounds(month: string, start: MonthStart = "salary", rule?: PaydayRule | null) {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const end = `${month}-${String(lastDay).padStart(2, "0")}`;
  if (start === "calendar") return { start: `${month}-01`, end };
  if (rule) {
    const laterMonth = shiftAnchor("month", `${month}-01`, 2);
    return { start: shiftAnchor("month", `${month}-01`, -2), end: `${laterMonth.slice(0, 7)}-01` };
  }
  return {
    start: salaryFetchStart({ start: `${month}-01`, end: `${month}-01` }, "month"),
    end,
  };
}

export function transactionMonth(date: string, paydays: ReadonlyMap<string, string>, start: MonthStart, rule?: PaydayRule | null): string {
  if (start === "calendar") return date.slice(0, 7);
  if (rule && rule.kind !== "calendar") {
    const anchor = `${date.slice(0, 7)}-01`;
    const candidates = new Map([-2, -1, 0, 1, 2].map((offset) => {
      const month = shiftAnchor("month", anchor, offset).slice(0, 7);
      return [month, paydays.get(month) ?? estimatedPeriodPayday(month, rule)];
    }));
    return salaryPeriodMonth(date, candidates);
  }
  return salaryPeriodMonth(date, paydays);
}

export function salaryFetchStart(range: DateRange, unit: PeriodUnit): string {
  if (unit !== "month" && unit !== "year") return range.start;
  const [year, month] = range.start.split("-").map(Number);
  const previousYear = month === 1 ? year - 1 : year;
  const previousMonth = month === 1 ? 12 : month - 1;
  const from = `${previousYear}-${String(previousMonth).padStart(2, "0")}-25`;
  return from < range.start ? from : range.start;
}

export function paydayByFundedMonth(
  transactions: { date: string; kind: string; merchant: string; categoryId: string | null }[],
  salaryCategoryIds: ReadonlySet<string>,
  rule?: PaydayRule | null,
): Map<string, string> {
  return paydaysFromSalaryDates(
    transactions.filter((transaction) => isSalaryIncome(transaction, salaryCategoryIds)).map((transaction) => transaction.date),
    rule,
  );
}

export function paydaysFromSalaryDates(dates: string[], rule?: PaydayRule | null): Map<string, string> {
  const paydays = new Map<string, string>();
  if (rule?.kind === "calendar") return paydays;
  for (const date of dates) {
    if (!rule && Number(date.slice(8, 10)) < SALARY_FROM_DAY) continue;
    let month = fundedMonth(date);
    if (rule) {
      const monthAnchor = `${date.slice(0, 7)}-01`;
      const nominalMonth = rule.kind === "before-end" ? shiftAnchor("month", monthAnchor, 1) : monthAnchor;
      const distance = (key: string, actual: string) => Math.abs(Date.parse(estimatedPeriodPayday(key, rule)) - Date.parse(actual));
      month = [-1, 0, 1]
        .map((offset) => shiftAnchor("month", nominalMonth, offset).slice(0, 7))
        .reduce((nearest, key) => distance(key, date) < distance(nearest, date) ? key : nearest, nominalMonth.slice(0, 7));
      const previous = paydays.get(month);
      if (previous && (distance(month, previous) < distance(month, date) || (distance(month, previous) === distance(month, date) && previous <= date))) continue;
      paydays.set(month, date);
      continue;
    }
    const current = paydays.get(month);
    if (!current || date < current) paydays.set(month, date);
  }
  return paydays;
}

// The funded month runs from its payday through the day before the next one.
// Spending before that payday stays with the previous salary, even when the account is already overdrawn.
export function salaryPeriodMonth(date: string, paydays: ReadonlyMap<string, string>): string {
  const ordered = [...paydays.entries()].sort((left, right) => left[1].localeCompare(right[1]));
  let month = date.slice(0, 7);
  for (const [funded, payday] of ordered) {
    if (payday <= date) month = funded;
    else break;
  }
  return month;
}

export function transactionInPeriod(
  transaction: { date: string; kind: string; merchant: string; categoryId: string | null },
  range: DateRange,
  unit: PeriodUnit,
  salaryCategoryIds: ReadonlySet<string>
): boolean {
  const lateSalary = isSalaryIncome(transaction, salaryCategoryIds) && Number(transaction.date.slice(8, 10)) >= SALARY_FROM_DAY;
  if (lateSalary) {
    if (unit !== "month" && unit !== "year") return false;
    const month = fundedMonth(transaction.date);
    return month >= range.start.slice(0, 7) && month <= range.end.slice(0, 7);
  }
  return transaction.date >= range.start && transaction.date <= range.end;
}
