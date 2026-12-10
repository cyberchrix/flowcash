import { nextBusinessDay, upcomingFixedCharges, type PlannedCharge } from "./budget";
import { daysInMonth, monthRange, monthsTouched, overlaps, parseISODate, shiftAnchor, shiftDate } from "./period";
import { configuredPeriodPayday, expectedPayday, type MonthStart, type PaydayRule } from "./salaryPeriod";

export type TroughCharge = { label: string; amountCents: number; due: string };

export type PaydayTrough = {
  payday: string;
  lowDate: string;
  lowCents: number;
  days: { date: string; cents: number }[];
  charges: TroughCharge[];
  causes: TroughCharge[];
};

function addMonths(date: string, count: number) {
  const [year, month, day] = date.split("-").map(Number);
  const absolute = year * 12 + (month - 1) + count;
  const nextYear = Math.floor(absolute / 12);
  const nextMonth = (absolute % 12) + 1;
  const clamped = Math.min(day, daysInMonth(nextYear, nextMonth));
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}

/** The next salary date. A future payday already in the books wins. Otherwise the last payday is repeated, one month at a time. */
export function nextPaydayOn(paydays: Iterable<string>, today: string): string | null {
  const dates = [...new Set(paydays)].filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  const upcoming = dates.find((date) => date > today);
  if (upcoming) return upcoming;
  const latest = dates.filter((date) => date <= today).at(-1);
  if (!latest) return null;
  for (let step = 1; step <= 18; step += 1) {
    const projected = addMonths(latest, step);
    if (projected > today) return projected;
  }
  return null;
}

/** Next payday from the books, projected from the last one, or five days before the month end. Weekend paydays move to the following Monday. */
export function resolveNextPayday(paydays: Iterable<string>, after: string, fundedMonth: string): string {
  return nextBusinessDay(nextPaydayOn(paydays, after) ?? expectedPayday(fundedMonth));
}

export function fundedPeriodEnd(paydays: ReadonlyMap<string, string>, start: string, month: string, rule?: PaydayRule | null) {
  const nextMonth = shiftAnchor("month", `${month}-01`, 1).slice(0, 7);
  const nextPayday = configuredPeriodPayday(paydays, nextMonth, rule) ?? resolveNextPayday(paydays.values(), start, month);
  return shiftDate(nextPayday, -1);
}

export function fixedChargePeriod(month: string, monthStart: MonthStart, paydays: ReadonlyMap<string, string>, rule?: PaydayRule | null) {
  const [year, monthNumber] = month.split("-").map(Number);
  const calendar = monthRange(year, monthNumber);
  if (monthStart === "calendar" || (!rule && paydays.size === 0)) return calendar;
  const start = paydays.get(month) ?? configuredPeriodPayday(paydays, month, rule) ?? calendar.start;
  return { start, end: fundedPeriodEnd(paydays, start, month, rule) };
}

/** Fixed charges from the period start through the day before payday, including one already due that has not been debited. Variable charges stay out. */
export function chargesUntilPayday(
  charges: PlannedCharge[],
  today: string,
  payday: string,
  posted: { date: string; amountCents: number; kind: string; categoryId: string | null; merchant: string }[],
  since: string = today,
): TroughCharge[] {
  const end = shiftDate(payday, -1);
  const start = since < today ? since : today;
  if (end < start) return [];
  const window = { start, end };
  const found: TroughCharge[] = [];
  for (const month of monthsTouched(window)) {
    const date = parseISODate(month);
    const overlap = overlaps(window, monthRange(date.getUTCFullYear(), date.getUTCMonth() + 1));
    if (!overlap) continue;
    found.push(...upcomingFixedCharges(charges, overlap, today, posted));
  }
  return found.sort((left, right) => left.due.localeCompare(right.due) || right.amountCents - left.amountCents);
}

/** Removes a remainder evenly across the days, so the last day carries the full amount. */
export function spreadRemainder(days: { cents: number }[], remainderCents: number) {
  if (remainderCents <= 0 || days.length === 0) return;
  days.forEach((day, index) => {
    const taken = index === days.length - 1 ? remainderCents : Math.floor((remainderCents * (index + 1)) / days.length);
    day.cents -= taken;
  });
}

/**
 * Running balance from today until the day before payday.
 * Charges still fall on their debit date. An unpaid charge whose debit is
 * already past is taken on today, so the path matches the reserved forecast.
 */
export function paydayTrough(input: {
  currentCents: number;
  today: string;
  payday: string;
  charges: TroughCharge[];
}): PaydayTrough | null {
  const end = shiftDate(input.payday, -1);
  if (end < input.today) return null;
  const charges = input.charges
    .filter((charge) => charge.amountCents > 0 && charge.due <= end)
    .sort((left, right) => left.due.localeCompare(right.due));
  const days: { date: string; cents: number }[] = [];
  let running = input.currentCents;
  let lowDate = input.today;
  let lowCents = running;
  for (let date = input.today; date <= end; date = shiftDate(date, 1)) {
    for (const charge of charges) {
      const dueToday = charge.due === date;
      const overdueToday = date === input.today && charge.due < input.today;
      if (dueToday || overdueToday) running -= charge.amountCents;
    }
    days.push({ date, cents: running });
    if (running < lowCents) {
      lowCents = running;
      lowDate = date;
    }
  }
  const causes = charges
    .filter((charge) => charge.due <= lowDate)
    .sort((left, right) => right.amountCents - left.amountCents || left.due.localeCompare(right.due))
    .slice(0, 3)
    .sort((left, right) => left.due.localeCompare(right.due) || right.amountCents - left.amountCents);
  return { payday: input.payday, lowDate, lowCents, days, charges, causes };
}
