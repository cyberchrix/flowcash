export const NEW_HOME_WIDGETS = ["balance", "categoryDonut", "operations"] as const;

export const HOME_WIDGETS = [
  "balance",
  "shortfall",
  ...NEW_HOME_WIDGETS.filter((id) => id !== "balance"),
  "months",
  "forecast",
  "spending",
  "categories",
  "transactions",
  "upcoming",
  "chart",
  "savings",
  "merchants",
  "figures",
] as const;

export const HOME_LAYOUT_VERSION = 2;

export type HomeWidget = (typeof HOME_WIDGETS)[number];

export const HOME_WIDGET_LABEL = {
  balance: "accountBalance",
  shortfall: "periodAlert",
  categoryDonut: "spendingByCategory",
  operations: "operationsTitle",
  months: "monthLedger",
  forecast: "forecastLeft",
  spending: "monthSpending",
  categories: "topCategories",
  transactions: "latestOperations",
  upcoming: "upcoming",
  chart: "sixMonths",
  savings: "savings",
  merchants: "topMerchants",
  figures: "moreFigures",
} as const;

export const DEFAULT_WIDE_WIDGETS: HomeWidget[] = ["balance", "shortfall", "months", "forecast", "savings"];

export const CHART_WIDGETS: HomeWidget[] = ["categoryDonut", "months", "chart", "savings"];

export type WidgetBoard = {
  order: HomeWidget[];
  hidden: HomeWidget[];
  wide: HomeWidget[];
};

export type HomeLayout = WidgetBoard & {
  version: number;
  charts: WidgetBoard;
};

const WIDGET_IDS = new Set<string>(HOME_WIDGETS);
const NEW_WIDGET_IDS = new Set<string>(NEW_HOME_WIDGETS);

function isWidget(id: unknown): id is HomeWidget {
  return typeof id === "string" && WIDGET_IDS.has(id);
}

function withEveryWidget(ids: HomeWidget[]): HomeWidget[] {
  const seen = new Set(ids);
  return [...ids, ...HOME_WIDGETS.filter((id) => !seen.has(id))];
}

export function freshCharts(): WidgetBoard {
  const shown = new Set<string>(CHART_WIDGETS);
  return {
    order: [...HOME_WIDGETS],
    hidden: HOME_WIDGETS.filter((id) => !shown.has(id)),
    wide: [...CHART_WIDGETS],
  };
}

function freshLayout(): HomeLayout {
  return {
    version: HOME_LAYOUT_VERSION,
    order: [...HOME_WIDGETS],
    hidden: HOME_WIDGETS.filter((id) => !NEW_WIDGET_IDS.has(id) && id !== "shortfall" && id !== "months"),
    wide: [...DEFAULT_WIDE_WIDGETS],
    charts: freshCharts(),
  };
}

function readBoard(value: unknown): WidgetBoard | undefined {
  if (!value || typeof value !== "object" || !Array.isArray((value as { order?: unknown }).order)) return undefined;
  const record = value as { order: unknown[]; hidden?: unknown; wide?: unknown };
  const order: HomeWidget[] = [];
  for (const id of record.order) {
    if (isWidget(id) && !order.includes(id)) order.push(id);
  }
  return {
    order: withEveryWidget(order),
    hidden: Array.isArray(record.hidden) ? record.hidden.filter(isWidget) : [],
    wide: readWide(record.wide) ?? [...CHART_WIDGETS],
  };
}

function readWide(value: unknown): HomeWidget[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const wide: HomeWidget[] = [];
  for (const id of value) {
    if (isWidget(id) && !wide.includes(id)) wide.push(id);
  }
  return wide;
}

function readSaved(raw: string): { version: number; order: HomeWidget[]; hidden: HomeWidget[]; wide?: HomeWidget[]; charts?: WidgetBoard } | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return { version: 0, order: [...HOME_WIDGETS], hidden: parsed.filter(isWidget) };
    }
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { order?: unknown }).order)) return null;
    const record = parsed as { version?: unknown; order: unknown[]; hidden?: unknown; wide?: unknown; charts?: unknown };
    const order: HomeWidget[] = [];
    for (const id of record.order) {
      if (isWidget(id) && !order.includes(id)) order.push(id);
    }
    const hidden = Array.isArray(record.hidden) ? record.hidden.filter(isWidget) : [];
    const version = typeof record.version === "number" ? record.version : 0;
    return { version, order, hidden, wide: readWide(record.wide), charts: readBoard(record.charts) };
  } catch {
    return null;
  }
}

/** Saved layouts older than the current version show the new tiles once and hide the previous ones. */
export function homeLayout(raw: string | null | undefined): HomeLayout {
  if (!raw) return freshLayout();
  const saved = readSaved(raw);
  if (!saved) return freshLayout();
  const wide = saved.wide ?? [...DEFAULT_WIDE_WIDGETS];
  const charts = saved.charts ?? freshCharts();
  if (saved.version >= HOME_LAYOUT_VERSION) {
    return { version: HOME_LAYOUT_VERSION, order: withEveryWidget(saved.order), hidden: saved.hidden, wide, charts };
  }
  const legacy = withEveryWidget(saved.order).filter((id) => !NEW_WIDGET_IDS.has(id) && id !== "shortfall" && id !== "months");
  return {
    version: HOME_LAYOUT_VERSION,
    order: ["balance", "shortfall", ...NEW_HOME_WIDGETS.filter((id) => id !== "balance"), "months", ...legacy],
    hidden: legacy,
    wide,
    charts,
  };
}

export function savedLayoutVersion(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const saved = readSaved(raw);
  return saved ? saved.version : null;
}

export function visibleHomeWidgets(layout: WidgetBoard): HomeWidget[] {
  const hidden = new Set(layout.hidden);
  return layout.order.filter((id) => !hidden.has(id));
}

export function homeLayoutJson(layout: Omit<HomeLayout, "charts"> & { charts?: WidgetBoard }): string {
  const charts = layout.charts ?? freshCharts();
  return JSON.stringify({
    version: HOME_LAYOUT_VERSION,
    order: withEveryWidget(layout.order),
    hidden: layout.hidden.filter(isWidget),
    wide: layout.wide.filter(isWidget),
    charts: {
      order: withEveryWidget(charts.order),
      hidden: charts.hidden.filter(isWidget),
      wide: charts.wide.filter(isWidget),
    },
  });
}
