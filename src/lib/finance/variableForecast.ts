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
 * Reserves the variable spending still needed to reach a category's usual
 * period. The usual amount is the median of the last six periods. A fast
 * start is not projected across the days left: once the usual amount is
 * already posted, nothing more is reserved.
 */
export function variableForecast(input: {
  periods: VariablePeriod[];
  currentKey: string;
  categoryIds: string[];
}): { remainingCents: number; rows: VariableForecastRow[] } {
  const past = input.periods
    .filter((period) => period.key < input.currentKey)
    .sort((left, right) => left.key.localeCompare(right.key))
    .slice(-6);
  const current = input.periods.find((period) => period.key === input.currentKey)?.spent ?? {};
  const rows = input.categoryIds.map((id) => {
    const pastCents = past.map((period) => Math.max(period.spent[id] ?? 0, 0)).filter((cents) => cents > 0);
    const typicalCents = median(pastCents);
    const spentCents = Math.max(current[id] ?? 0, 0);
    const projectedCents = Math.max(typicalCents, spentCents);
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
