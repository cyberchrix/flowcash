import { describe, expect, it } from "vitest";
import { CHART_WIDGETS, DEFAULT_WIDE_WIDGETS, HOME_WIDGETS, homeLayout, homeLayoutJson, savedLayoutVersion, visibleHomeWidgets } from "./homeWidgets";

const synthesis = ["balance", "operations"];

describe("home widgets", () => {
  it("shows the default tiles when nothing is saved", () => {
    expect(visibleHomeWidgets(homeLayout(null))).toEqual(synthesis);
    expect(visibleHomeWidgets(homeLayout("not json"))).toEqual(synthesis);
    expect(homeLayout(null).hidden).toEqual(HOME_WIDGETS.filter((id) => !synthesis.includes(id)));
    expect(homeLayout(null).wide).toEqual(DEFAULT_WIDE_WIDGETS);
  });

  it("shows the new tiles once and keeps the previous order hidden", () => {
    const layout = homeLayout(JSON.stringify({
      order: ["transactions", "forecast", "spending"],
      hidden: ["chart"],
    }));
    expect(visibleHomeWidgets(layout)).toEqual(synthesis);
    expect(layout.order.slice(0, 6)).toEqual(["balance", "budgetRisk", "shortfall", "categoryDonut", "operations", "months"]);
    expect(layout.order[6]).toBe("transactions");
    expect(layout.order[7]).toBe("forecast");
    expect(layout.hidden).toEqual(expect.arrayContaining(["forecast", "transactions", "chart"]));
    expect(savedLayoutVersion(JSON.stringify({ order: ["forecast"], hidden: [] }))).toBe(0);
  });

  it("adds the budget widget once to a version 2 synthesis without moving saved tiles", () => {
    const layout = homeLayout(JSON.stringify({
      version: 2,
      order: ["transactions", "balance", "forecast"],
      hidden: ["balance", "forecast"],
      wide: ["transactions"],
      charts: { order: ["chart"], hidden: ["balance"], wide: [] },
    }));
    expect(layout.order.slice(0, 4)).toEqual(["transactions", "balance", "budgetRisk", "forecast"]);
    expect(visibleHomeWidgets(layout)).toEqual(synthesis);
    expect(layout.wide).toEqual(["transactions"]);
    expect(layout.charts.order[0]).toBe("chart");
    expect(layout.charts.order).toContain("budgetRisk");
    expect(visibleHomeWidgets(layout.charts)).not.toContain("budgetRisk");
    expect(homeLayout(homeLayoutJson({ ...layout, hidden: [...layout.hidden, "budgetRisk"] })).hidden).toContain("budgetRisk");
  });

  it("hides overlapping widgets once and moves the monthly summary to charts", () => {
    const layout = homeLayout(JSON.stringify({
      version: 3,
      order: [...HOME_WIDGETS],
      hidden: ["balance", "categories"],
      charts: { ...homeLayout(null).charts, hidden: ["months", "balance", "budgetRisk"] },
    }));
    expect(visibleHomeWidgets(layout)).toEqual(synthesis);
    expect(visibleHomeWidgets(layout)).not.toContain("transactions");
    expect(visibleHomeWidgets(layout)).not.toContain("upcoming");
    expect(visibleHomeWidgets(layout)).not.toContain("months");
    expect(visibleHomeWidgets(layout.charts)).toContain("months");
    expect(visibleHomeWidgets(layout.charts)).not.toContain("balance");
    const customized = homeLayout(homeLayoutJson({ ...layout, hidden: layout.hidden.filter((id) => id !== "transactions") }));
    expect(visibleHomeWidgets(customized)).toContain("transactions");
  });

  it("simplifies a version 4 synthesis and preserves an existing charts layout", () => {
    const charts = homeLayout(null).charts;
    const layout = homeLayout(JSON.stringify({ version: 4, order: HOME_WIDGETS, hidden: ["balance"], charts }));
    expect(visibleHomeWidgets(layout)).toEqual(synthesis);
    expect(layout.charts).toEqual(charts);
  });

  it("keeps placement of the beta widget independent on both pages", () => {
    const layout = homeLayout(null);
    const saved = homeLayout(homeLayoutJson({
      ...layout,
      hidden: [...layout.hidden, "budgetRisk"],
      charts: { ...layout.charts, hidden: layout.charts.hidden.filter((id) => id !== "budgetRisk") },
    }));
    expect(visibleHomeWidgets(saved)).not.toContain("budgetRisk");
    expect(visibleHomeWidgets(saved.charts)).toContain("budgetRisk");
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
