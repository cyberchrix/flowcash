import { describe, expect, it } from "vitest";
import { applySimulations, clipForecastDays, forecastSpendingRoom, forecastStats } from "./forecastView";

const days = [
  { date: "2026-12-06", label: "6 déc.", cents: 51977 },
  { date: "2026-12-07", label: "7 déc.", cents: -51584 },
  { date: "2026-12-10", label: "10 déc.", cents: -60482 },
  { date: "2026-12-27", label: "27 déc.", cents: -121007 },
];

describe("forecastView", () => {
  it("clips the path to the selected horizon without inventing days", () => {
    expect(clipForecastDays(days, "2026-12-06", "7", "2026-12-27").map((day) => day.date)).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-10",
    ]);
    expect(clipForecastDays(days, "2026-12-06", "period", "2026-12-10").map((day) => day.date)).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-10",
    ]);
  });

  it("applies simulations cumulatively on matching dates", () => {
    const next = applySimulations(days, [
      { id: "a", date: "2026-12-07", label: "Bonus", amountCents: 10000, kind: "income" },
      { id: "b", date: "2026-12-10", label: "Gift", amountCents: 2000, kind: "expense" },
    ]);
    expect(next[0].cents).toBe(51977);
    expect(next[1].cents).toBe(-41584);
    expect(next[2].cents).toBe(-52482);
    expect(next[3].cents).toBe(-113007);
  });

  it("reports overdraft stats from the path", () => {
    const stats = forecastStats(days);
    expect(stats.forecastCents).toBe(-121007);
    expect(stats.lowCents).toBe(-121007);
    expect(stats.lowDate).toBe("2026-12-27");
    expect(stats.firstNegativeDate).toBe("2026-12-07");
    expect(stats.overdraftDays).toBe(3);
    expect(stats.overdraftFrom).toBe("2026-12-07");
    expect(stats.overdraftTo).toBe("2026-12-27");
  });

  it("stays quiet when the path never goes negative", () => {
    const stats = forecastStats([
      { date: "2026-12-06", label: "6", cents: 100 },
      { date: "2026-12-07", label: "7", cents: 80 },
    ]);
    expect(stats.firstNegativeDate).toBeNull();
    expect(stats.overdraftDays).toBe(0);
  });

  it("uses the lowest future balance after the purchase and subtracts the minimum to keep", () => {
    const balances = [
      { date: "2026-12-06", label: "6", cents: 10000 },
      { date: "2026-12-07", label: "7", cents: 35000 },
      { date: "2026-12-08", label: "8", cents: 32000 },
      { date: "2026-12-09", label: "9", cents: 37000 },
    ];
    expect(forecastSpendingRoom(balances, "2026-12-07", 20000)).toEqual({
      availableCents: 12000, shortfallCents: 0, lowDate: "2026-12-08",
    });
    expect(forecastSpendingRoom(balances, "2026-12-07", 35000)).toEqual({
      availableCents: 0, shortfallCents: 3000, lowDate: "2026-12-08",
    });
    expect(forecastSpendingRoom(balances, "2026-12-07", 32000)?.availableCents).toBe(0);
    expect(forecastSpendingRoom(balances, "2026-12-10", 0)).toBeNull();
    expect(forecastSpendingRoom(balances, "2026-12-07", -1)).toBeNull();
  });
});
