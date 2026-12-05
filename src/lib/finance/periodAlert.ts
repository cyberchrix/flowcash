import { inclusiveDays, shiftDate } from "@/lib/finance/period";

export type PeriodAlertKind = "already" | "charges" | "pace" | "safe";

export type PeriodAlert = {
  kind: PeriodAlertKind;
  date: string;
  forecastCents: number;
};

export type UpcomingCharge = { due: string; amountCents: number };

/**
 * During the current salary period, says whether the balance stays positive
 * until the period ends. Planned charges are applied on their due dates.
 * If those charges leave money over, the posted daily spending is extended
 * over the days that remain.
 */
export function periodAlert(input: {
  currentCents: number;
  spentCents: number;
  upcoming: UpcomingCharge[];
  periodStart: string;
  periodEnd: string;
  today: string;
}): PeriodAlert | null {
  if (input.today < input.periodStart || input.today > input.periodEnd) return null;
  const upcoming = input.upcoming
    .filter((charge) => charge.amountCents > 0 && charge.due >= input.today && charge.due <= input.periodEnd)
    .sort((left, right) => left.due.localeCompare(right.due));
  const upcomingCents = upcoming.reduce((sum, charge) => sum + charge.amountCents, 0);
  const forecastCents = input.currentCents - upcomingCents;
  if (input.currentCents < 0) return { kind: "already", date: input.today, forecastCents };

  let running = input.currentCents;
  for (const charge of upcoming) {
    running -= charge.amountCents;
    if (running < 0) return { kind: "charges", date: charge.due, forecastCents };
  }

  const elapsedDays = inclusiveDays(input.periodStart, input.today);
  const remainingDays = input.today < input.periodEnd ? inclusiveDays(shiftDate(input.today, 1), input.periodEnd) : 0;
  if (elapsedDays > 0 && input.spentCents > 0 && remainingDays > 0 && forecastCents >= 0) {
    const dailyCents = input.spentCents / elapsedDays;
    const days = Math.floor(forecastCents / dailyCents) + 1;
    if (days <= remainingDays) {
      return { kind: "pace", date: shiftDate(input.today, days), forecastCents };
    }
  }
  return { kind: "safe", date: input.periodEnd, forecastCents };
}
