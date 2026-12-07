import { shiftDate } from "./period";

export type ForecastDayPoint = { date: string; label: string; cents: number };

export type ForecastOperation = {
  id: string;
  date: string;
  label: string;
  dueLabel: string;
  amountCents: number;
  kind: "expense" | "income";
  iconName: string;
  color: string;
  simulated?: boolean;
};

export type SimulatedOperation = {
  id: string;
  date: string;
  label: string;
  amountCents: number;
  kind: "expense" | "income";
};

export type ForecastHorizon = "period" | "7" | "30" | "60" | "90";

/** Clip the daily path to the chosen horizon, keeping at least today. */
export function clipForecastDays(days: ForecastDayPoint[], today: string, horizon: ForecastHorizon, periodEnd: string) {
  if (days.length === 0) return days;
  if (horizon === "period") return days.filter((day) => day.date <= periodEnd);
  const end = shiftDate(today, Number(horizon) - 1);
  return days.filter((day) => day.date >= today && day.date <= end);
}

/** Apply simulated ops on top of an already built running-balance path. */
export function applySimulations(days: ForecastDayPoint[], simulations: SimulatedOperation[]) {
  if (simulations.length === 0) return days;
  const ordered = [...simulations].sort((left, right) => left.date.localeCompare(right.date));
  let extra = 0;
  let simIndex = 0;
  return days.map((day) => {
    while (simIndex < ordered.length && ordered[simIndex].date === day.date) {
      const sim = ordered[simIndex];
      extra += sim.kind === "income" ? sim.amountCents : -sim.amountCents;
      simIndex += 1;
    }
    return { ...day, cents: day.cents + extra };
  });
}

export function forecastStats(days: ForecastDayPoint[]) {
  if (days.length === 0) {
    return {
      forecastCents: 0,
      lowCents: 0,
      lowDate: null as string | null,
      firstNegativeDate: null as string | null,
      overdraftDays: 0,
      overdraftFrom: null as string | null,
      overdraftTo: null as string | null,
    };
  }
  let lowCents = days[0].cents;
  let lowDate = days[0].date;
  let firstNegativeDate: string | null = null;
  let overdraftDays = 0;
  let overdraftFrom: string | null = null;
  let overdraftTo: string | null = null;
  for (const day of days) {
    if (day.cents < lowCents) {
      lowCents = day.cents;
      lowDate = day.date;
    }
    if (day.cents < 0) {
      overdraftDays += 1;
      if (!firstNegativeDate) firstNegativeDate = day.date;
      if (!overdraftFrom) overdraftFrom = day.date;
      overdraftTo = day.date;
    }
  }
  return {
    forecastCents: days[days.length - 1].cents,
    lowCents,
    lowDate,
    firstNegativeDate,
    overdraftDays,
    overdraftFrom,
    overdraftTo,
  };
}

export function forecastSpendingRoom(days: ForecastDayPoint[], purchaseDate: string, minimumCents: number) {
  if (!days.some((day) => day.date === purchaseDate) || minimumCents < 0 || !Number.isSafeInteger(minimumCents)) return null;
  const { lowCents, lowDate } = forecastStats(days.filter((day) => day.date >= purchaseDate));
  if (!lowDate) return null;
  const difference = lowCents - minimumCents;
  return {
    availableCents: Math.max(0, difference),
    shortfallCents: Math.max(0, -difference),
    lowDate,
  };
}

export function dayDeltaCents(days: ForecastDayPoint[], date: string, currentCents: number) {
  const index = days.findIndex((day) => day.date === date);
  if (index < 0) return 0;
  const previous = index === 0 ? currentCents : days[index - 1].cents;
  return days[index].cents - previous;
}
