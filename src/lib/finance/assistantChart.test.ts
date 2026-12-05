import { describe, expect, it } from "vitest";
import { assistantChart, collectChartSource, type ChartSources } from "./assistantChart";

function sources(): ChartSources {
  return { periods: [], breakdown: [], latest: null };
}

describe("assistant chart", () => {
  it("draws a histogram when months are compared", () => {
    const source = sources();
    collectChartSource("spending_total", {
      months: [
        { period: "2026-06", euros: "140.00" },
        { period: "2026-12", euros: "33.90" },
      ],
    }, source);
    expect(assistantChart("histogram", source)).toEqual({
      type: "histogram",
      bars: [
        { label: "2026-06", cents: 14000 },
        { label: "2026-12", cents: 3390 },
      ],
    });
  });

  it("draws bars for a category comparison and skips a single amount", () => {
    const source = sources();
    collectChartSource("period_detail", {
      period: "2026-12",
      spentEuros: "777.15",
      categories: [
        { name: "Crédit conso", euros: "428.45" },
        { name: "Restaurants", euros: "343.30" },
      ],
    }, source);
    expect(assistantChart("bars", source)?.type).toBe("bars");
    expect(assistantChart("none", source)).toBeNull();
    collectChartSource("spending_total", {
      months: [
        { period: "2026-10", euros: "2700.00" },
        { period: "2026-11", euros: "2758.54" },
      ],
    }, source);
    expect(assistantChart("histogram", source)?.type).toBe("histogram");
    expect(assistantChart("bars", source)?.type).toBe("bars");
  });
});
