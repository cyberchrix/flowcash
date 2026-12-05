import { describe, expect, it } from "vitest";
import { HOME_WIDGETS, NEW_HOME_WIDGETS, homeLayout, homeLayoutJson, savedLayoutVersion, visibleHomeWidgets } from "./homeWidgets";

const freshIds = new Set<string>(NEW_HOME_WIDGETS);
const legacy = HOME_WIDGETS.filter((id) => !freshIds.has(id));

describe("home widgets", () => {
  it("shows the three new tiles when nothing is saved", () => {
    expect(visibleHomeWidgets(homeLayout(null))).toEqual([...NEW_HOME_WIDGETS]);
    expect(visibleHomeWidgets(homeLayout("not json"))).toEqual([...NEW_HOME_WIDGETS]);
    expect(homeLayout(null).hidden).toEqual(legacy);
  });

  it("shows the new tiles once and keeps the previous order hidden", () => {
    const layout = homeLayout(JSON.stringify({
      order: ["transactions", "forecast", "spending"],
      hidden: ["chart"],
    }));
    expect(visibleHomeWidgets(layout)).toEqual([...NEW_HOME_WIDGETS]);
    expect(layout.order.slice(0, 3)).toEqual([...NEW_HOME_WIDGETS]);
    expect(layout.order[3]).toBe("transactions");
    expect(layout.order[4]).toBe("forecast");
    expect(layout.hidden).toEqual(expect.arrayContaining(["forecast", "transactions", "chart"]));
    expect(savedLayoutVersion(JSON.stringify({ order: ["forecast"], hidden: [] }))).toBe(0);
  });

  it("keeps a choice made after the new layout version", () => {
    const saved = homeLayoutJson({
      version: 2,
      order: ["transactions", "forecast", "balance"],
      hidden: ["forecast"],
    });
    const layout = homeLayout(saved);
    expect(visibleHomeWidgets(layout)[0]).toBe("transactions");
    expect(visibleHomeWidgets(layout)).not.toContain("forecast");
    expect(visibleHomeWidgets(layout)).toContain("balance");
    expect(layout.order).toEqual(["transactions", "forecast", "balance", ...HOME_WIDGETS.filter((id) => id !== "transactions" && id !== "forecast" && id !== "balance")]);
  });
});
