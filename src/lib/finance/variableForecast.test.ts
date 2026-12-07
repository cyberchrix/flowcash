import { describe, expect, it } from "vitest";
import { variableForecast, variableSpendingTrend } from "./variableForecast";
import type { SpendingTransaction } from "./spending";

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

describe("variable spending trend", () => {
  const row = (date: string, amountCents: number, overrides: Partial<SpendingTransaction> = {}): SpendingTransaction => ({
    id: date,
    date,
    amountCents,
    kind: "expense",
    categoryId: "groceries",
    merchant: "",
    currency: "EUR",
    ...overrides,
  });
  const base = { categoryIds: new Set(["groceries"]), currency: "EUR", period: "2026-12", paydays: new Map<string, string>() };

  it("compares the same elapsed days, net of refunds and excluding fixed charges and future debits", () => {
    expect(variableSpendingTrend({
      ...base,
      monthStart: "calendar",
      periodStart: "2026-12-01",
      today: "2026-12-07",
      transactions: [
        row("2026-10-01", -1000),
        row("2026-10-08", -9000),
        row("2026-11-07", -3000),
        row("2026-12-01", -5000),
        row("2026-12-07", 500),
        row("2026-12-07", -10000, { categoryId: "rent" }),
        row("2026-12-07", -10000, { currency: "USD" }),
        row("2026-12-08", -5000),
      ],
    })).toEqual({ actualCents: 4500, expectedCents: 2000 });
  });

  it("starts at payday and requires at least two comparable periods", () => {
    const salaryPeriod = {
      ...base,
      monthStart: "salary" as const,
      periodStart: "2026-11-27",
      today: "2026-12-02",
      paydays: new Map([["2026-10", "2026-09-25"], ["2026-11", "2026-10-26"], ["2026-12", "2026-11-27"]]),
    };
    const transactions = [
      row("2026-09-25", -1000),
      row("2026-10-31", -3000),
      row("2026-11-01", -9000),
      row("2026-11-27", -500),
      row("2026-12-02", -1000),
    ];
    expect(variableSpendingTrend({ ...salaryPeriod, transactions })).toEqual({ actualCents: 1500, expectedCents: 2000 });
    expect(variableSpendingTrend({ ...salaryPeriod, transactions: transactions.slice(1) })).toBeNull();
  });
});
