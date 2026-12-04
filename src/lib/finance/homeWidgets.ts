export const HOME_WIDGETS = [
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

export type HomeWidget = (typeof HOME_WIDGETS)[number];

export type HomeLayout = {
  order: HomeWidget[];
  hidden: HomeWidget[];
};

const WIDGET_IDS = new Set<string>(HOME_WIDGETS);

function isWidget(id: unknown): id is HomeWidget {
  return typeof id === "string" && WIDGET_IDS.has(id);
}

function withEveryWidget(ids: HomeWidget[]): HomeWidget[] {
  const seen = new Set(ids);
  return [...ids, ...HOME_WIDGETS.filter((id) => !seen.has(id))];
}

/** A saved list of hidden ids keeps the original order. An object keeps a custom order. */
export function homeLayout(raw: string | null | undefined): HomeLayout {
  const fallback = (): HomeLayout => ({ order: [...HOME_WIDGETS], hidden: [] });
  if (!raw) return fallback();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return { order: [...HOME_WIDGETS], hidden: parsed.filter(isWidget) };
    }
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { order?: unknown }).order)) return fallback();
    const record = parsed as { order: unknown[]; hidden?: unknown };
    const order: HomeWidget[] = [];
    for (const id of record.order) {
      if (isWidget(id) && !order.includes(id)) order.push(id);
    }
    const hidden = Array.isArray(record.hidden) ? record.hidden.filter(isWidget) : [];
    return { order: withEveryWidget(order), hidden };
  } catch {
    return fallback();
  }
}

export function visibleHomeWidgets(layout: HomeLayout): HomeWidget[] {
  const hidden = new Set(layout.hidden);
  return layout.order.filter((id) => !hidden.has(id));
}

export function homeLayoutJson(layout: HomeLayout): string {
  return JSON.stringify({ order: withEveryWidget(layout.order), hidden: layout.hidden.filter(isWidget) });
}
