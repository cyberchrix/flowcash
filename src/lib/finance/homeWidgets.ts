export const HOME_WIDGETS = [
  "forecast",
  "spending",
  "categories",
  "transactions",
  "upcoming",
  "chart",
  "merchants",
  "figures",
] as const;

export type HomeWidget = (typeof HOME_WIDGETS)[number];

const WIDGET_IDS = new Set<string>(HOME_WIDGETS);

/** Hidden widget ids. An empty list means every tile is shown. */
export function hiddenWidgetIds(raw: string | null | undefined): HomeWidget[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is HomeWidget => typeof id === "string" && WIDGET_IDS.has(id));
  } catch {
    return [];
  }
}

export function visibleWidgets(raw: string | null | undefined): Set<HomeWidget> {
  const hidden = new Set(hiddenWidgetIds(raw));
  return new Set(HOME_WIDGETS.filter((id) => !hidden.has(id)));
}

export function hiddenWidgetsJson(visible: Iterable<HomeWidget>): string {
  const shown = new Set(visible);
  return JSON.stringify(HOME_WIDGETS.filter((id) => !shown.has(id)));
}
