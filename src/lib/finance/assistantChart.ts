export type AssistantBar = { label: string; cents: number };

export type AssistantChart = { type: "histogram" | "bars"; bars: AssistantBar[] };

export type ChartSources = { periods: AssistantBar[]; breakdown: AssistantBar[]; latest: "periods" | "breakdown" | null };

function centsFromEuros(value: unknown) {
  if (typeof value !== "string" || !/^-?\d+\.\d{2}$/.test(value)) return null;
  return Math.round(Number(value) * 100);
}

function barsFrom(rows: unknown, labelKey: string, eurosKey: string) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const record = row as Record<string, unknown>;
    const label = record[labelKey];
    const cents = centsFromEuros(record[eurosKey]);
    if (typeof label !== "string" || cents == null || cents <= 0) return [];
    return [{ label, cents }];
  });
}

export function collectChartSource(name: string, result: unknown, source: ChartSources) {
  if (!result || typeof result !== "object") return;
  const record = result as Record<string, unknown>;
  if (name === "list_periods" || name === "spending_total") {
    const periods = barsFrom(name === "list_periods" ? record.periods : record.months, name === "list_periods" ? "period" : "period", name === "list_periods" ? "spentEuros" : "euros");
    if (periods.length > 1) {
      source.periods = periods;
      source.latest = "periods";
    }
  }
  if (name === "period_detail") {
    const categories = barsFrom(record.categories, "name", "euros");
    if (categories.length > 0) {
      source.breakdown = categories;
      source.latest = "breakdown";
    }
    const cents = centsFromEuros(record.spentEuros);
    if (typeof record.period === "string" && cents != null && cents > 0) {
      source.periods = [...source.periods.filter((bar) => bar.label !== record.period), { label: record.period, cents: cents }]
        .sort((left, right) => left.label.localeCompare(right.label));
    }
  }
  if (name === "top_merchants") {
    const merchants = barsFrom(record.merchants, "merchant", "euros");
    if (merchants.length > 0) {
      source.breakdown = merchants;
      source.latest = "breakdown";
    }
  }
}

export function assistantChart(request: string, source: ChartSources): AssistantChart | null {
  const histogram = source.periods.length >= 2 ? { type: "histogram" as const, bars: source.periods.slice(-8) } : null;
  const bars = source.breakdown.length >= 2
    ? { type: "bars" as const, bars: [...source.breakdown].sort((left, right) => right.cents - left.cents).slice(0, 8) }
    : null;
  if (request === "histogram") return histogram ?? bars;
  if (request === "bars") return bars ?? histogram;
  if (source.latest === "periods") return histogram ?? bars;
  if (source.latest === "breakdown") return bars ?? histogram;
  return histogram ?? bars;
}
