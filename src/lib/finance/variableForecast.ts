export type VariablePeriod = { key: string; spent: Record<string, number> };

export type VariableForecastRow = {
  id: string;
  pastCents: number[];
  typicalCents: number;
  spentCents: number;
  remainingCents: number;
};

function median(values: number[]) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/**
 * Projects the variable spending still to come in the current period.
 * Each category keeps the higher of its recent typical period and the
 * pace already posted, then subtracts what is already spent.
 */
export function variableForecast(input: {
  periods: VariablePeriod[];
  currentKey: string;
  categoryIds: string[];
  elapsedDays: number;
  periodDays: number;
}): { remainingCents: number; rows: VariableForecastRow[] } {
  const past = input.periods
    .filter((period) => period.key < input.currentKey)
    .sort((left, right) => left.key.localeCompare(right.key))
    .slice(-6);
  const current = input.periods.find((period) => period.key === input.currentKey)?.spent ?? {};
  const periodDays = Math.max(input.periodDays, 1);
  const elapsedDays = Math.min(Math.max(input.elapsedDays, 0), periodDays);
  const rows = input.categoryIds.map((id) => {
    const pastCents = past.map((period) => Math.max(period.spent[id] ?? 0, 0)).filter((cents) => cents > 0);
    const typicalCents = median(pastCents);
    const spentCents = Math.max(current[id] ?? 0, 0);
    const paceCents = elapsedDays > 0 ? Math.round((spentCents * periodDays) / elapsedDays) : 0;
    const projectedCents = Math.max(typicalCents, paceCents, spentCents);
    return {
      id,
      pastCents,
      typicalCents,
      spentCents,
      remainingCents: projectedCents - spentCents,
    };
  });
  return {
    remainingCents: rows.reduce((sum, row) => sum + row.remainingCents, 0),
    rows,
  };
}
