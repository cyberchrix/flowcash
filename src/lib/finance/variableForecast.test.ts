import { describe, expect, it } from "vitest";
import { variableForecast } from "./variableForecast";

describe("variable forecast", () => {
  it("reserves what is left to reach the usual period", () => {
    const forecast = variableForecast({
      currentKey: "2026-12",
      categoryIds: ["groceries"],
      periods: [
        { key: "2026-09", spent: { groceries: 38000 } },
        { key: "2026-10", spent: { groceries: 42000 } },
        { key: "2026-11", spent: { groceries: 40000 } },
        { key: "2026-12", spent: { groceries: 10000 } },
      ],
    });
    expect(forecast.rows[0]).toMatchObject({ typicalCents: 40000, remainingCents: 30000 });
    expect(forecast.remainingCents).toBe(30000);
  });

  it("does not project a fast start across the rest of the period", () => {
    const forecast = variableForecast({
      currentKey: "2026-12",
      categoryIds: ["restaurants"],
      periods: [
        { key: "2026-11", spent: { restaurants: 20000 } },
        { key: "2026-12", spent: { restaurants: 20000 } },
      ],
    });
    expect(forecast.rows[0].remainingCents).toBe(0);
  });

  it("reserves nothing when the category has no history", () => {
    const forecast = variableForecast({
      currentKey: "2026-12",
      categoryIds: ["fuel"],
      periods: [{ key: "2026-12", spent: { fuel: 9000 } }],
    });
    expect(forecast.rows[0].remainingCents).toBe(0);
  });
});
