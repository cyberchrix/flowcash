import { describe, expect, it } from "vitest";
import { HOME_WIDGETS, homeLayout, homeLayoutJson, visibleHomeWidgets } from "./homeWidgets";

describe("home widgets", () => {
  it("shows every tile in the default order when nothing is saved", () => {
    expect(visibleHomeWidgets(homeLayout(null))).toEqual([...HOME_WIDGETS]);
    expect(visibleHomeWidgets(homeLayout("not json"))).toEqual([...HOME_WIDGETS]);
  });

  it("keeps hiding the tiles stored as a plain list", () => {
    const visible = visibleHomeWidgets(homeLayout(JSON.stringify(["forecast", "unknown", "chart"])));
    expect(visible.includes("forecast")).toBe(false);
    expect(visible.includes("chart")).toBe(false);
    expect(visible[0]).toBe("spending");
  });

  it("renders the saved order and appends a tile the account has never seen", () => {
    const saved = homeLayoutJson({
      order: ["transactions", "forecast"],
      hidden: ["forecast"],
    });
    const layout = homeLayout(saved);
    expect(visibleHomeWidgets(layout)[0]).toBe("transactions");
    expect(visibleHomeWidgets(layout)).not.toContain("forecast");
    expect(layout.order).toEqual(["transactions", "forecast", ...HOME_WIDGETS.filter((id) => id !== "transactions" && id !== "forecast")]);
  });
});
