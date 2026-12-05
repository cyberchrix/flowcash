import { describe, expect, it } from "vitest";
import { variableForecast } from "./variableForecast";

describe("variable forecast", () => {
  it("keeps the usual period when the current pace is slower", () => {
    const forecast = variableForecast({
      currentKey: "2026-12",
      categoryIds: ["groceries"],
      elapsedDays: 10,
      periodDays: 30,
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

  it("follows the current pace when it already exceeds the history", () => {
    const forecast = variableForecast({
      currentKey: "2026-12",
      categoryIds: ["restaurants"],
      elapsedDays: 10,
      periodDays: 30,
      periods: [
        { key: "2026-11", spent: { restaurants: 20000 } },
        { key: "2026-12", spent: { restaurants: 20000 } },
      ],
    });
    expect(forecast.rows[0].remainingCents).toBe(40000);
  });

  it("uses only the current pace when the category has no history", () => {
    const forecast = variableForecast({
      currentKey: "2026-12",
      categoryIds: ["fuel"],
      elapsedDays: 9,
      periodDays: 30,
      periods: [{ key: "2026-12", spent: { fuel: 9000 } }],
    });
    expect(forecast.rows[0].remainingCents).toBe(21000);
  });
});
