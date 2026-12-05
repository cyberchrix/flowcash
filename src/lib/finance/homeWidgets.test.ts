import { describe, expect, it } from "vitest";
import { CHART_WIDGETS, DEFAULT_WIDE_WIDGETS, HOME_WIDGETS, NEW_HOME_WIDGETS, homeLayout, homeLayoutJson, savedLayoutVersion, visibleHomeWidgets } from "./homeWidgets";

const freshIds = new Set<string>(NEW_HOME_WIDGETS);
const legacy = HOME_WIDGETS.filter((id) => !freshIds.has(id));

describe("home widgets", () => {
  it("shows the three new tiles when nothing is saved", () => {
    expect(visibleHomeWidgets(homeLayout(null))).toEqual(["balance", "shortfall", "categoryDonut", "operations", "months"]);
    expect(visibleHomeWidgets(homeLayout("not json"))).toEqual(["balance", "shortfall", "categoryDonut", "operations", "months"]);
    expect(homeLayout(null).hidden).toEqual(legacy.filter((id) => id !== "shortfall" && id !== "months"));
    expect(homeLayout(null).wide).toEqual(DEFAULT_WIDE_WIDGETS);
  });

  it("shows the new tiles once and keeps the previous order hidden", () => {
    const layout = homeLayout(JSON.stringify({
      order: ["transactions", "forecast", "spending"],
      hidden: ["chart"],
    }));
    expect(visibleHomeWidgets(layout)).toEqual(["balance", "shortfall", "categoryDonut", "operations", "months"]);
    expect(layout.order.slice(0, 5)).toEqual(["balance", "shortfall", "categoryDonut", "operations", "months"]);
    expect(layout.order[5]).toBe("transactions");
    expect(layout.order[6]).toBe("forecast");
    expect(layout.hidden).toEqual(expect.arrayContaining(["forecast", "transactions", "chart"]));
    expect(savedLayoutVersion(JSON.stringify({ order: ["forecast"], hidden: [] }))).toBe(0);
  });

  it("keeps a choice made after the new layout version", () => {
    const saved = homeLayoutJson({
      version: 2,
      order: ["transactions", "forecast", "balance"],
      hidden: ["forecast"],
      wide: ["transactions"],
    });
    const layout = homeLayout(saved);
    expect(visibleHomeWidgets(layout)[0]).toBe("transactions");
    expect(visibleHomeWidgets(layout)).not.toContain("forecast");
    expect(visibleHomeWidgets(layout)).toContain("balance");
    expect(layout.wide).toEqual(["transactions"]);
    expect(layout.order).toEqual(["transactions", "forecast", "balance", ...HOME_WIDGETS.filter((id) => id !== "transactions" && id !== "forecast" && id !== "balance")]);
  });

  it("keeps an empty desktop width choice", () => {
    const layout = homeLayout(JSON.stringify({ version: 2, order: ["balance"], hidden: [], wide: [] }));
    expect(layout.wide).toEqual([]);
  });

  it("opens a charts board that can hold any widget", () => {
    const layout = homeLayout(JSON.stringify({ version: 2, order: ["balance"], hidden: [], wide: ["balance"] }));
    expect(visibleHomeWidgets(layout.charts)).toEqual([...CHART_WIDGETS]);
    const saved = homeLayout(homeLayoutJson({
      ...layout,
      charts: { order: ["balance"], hidden: HOME_WIDGETS.filter((id) => id !== "balance"), wide: ["balance"] },
    }));
    expect(visibleHomeWidgets(saved.charts)).toEqual(["balance"]);
    expect(saved.charts.wide).toEqual(["balance"]);
    expect(visibleHomeWidgets(saved)).toEqual(visibleHomeWidgets(layout));
  });
});
