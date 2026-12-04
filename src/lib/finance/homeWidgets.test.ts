import { describe, expect, it } from "vitest";
import { hiddenWidgetsJson, visibleWidgets } from "./homeWidgets";

describe("home widgets", () => {
  it("shows every tile when nothing is saved", () => {
    expect(visibleWidgets(null).size).toBe(8);
    expect(visibleWidgets("not json").size).toBe(8);
  });

  it("hides only the tiles stored for the account", () => {
    const visible = visibleWidgets(JSON.stringify(["forecast", "unknown", "chart"]));
    expect(visible.has("forecast")).toBe(false);
    expect(visible.has("chart")).toBe(false);
    expect(visible.has("spending")).toBe(true);
    expect(hiddenWidgetsJson(visible)).toBe(JSON.stringify(["forecast", "chart"]));
  });
});
