import { describe, expect, it } from "vitest";
import { forecastVariableSpending, variableSpendingTrend } from "./variableForecast";
import type { SpendingTransaction } from "./spending";

describe("forecast with category limits", () => {
  const categories = [
    { id: "daily", name: "Vie quotidienne" },
    { id: "groceries", name: "Alimentation", parentId: "daily" },
    { id: "restaurants", name: "Restaurants", parentId: "daily" },
  ];
  const base = {
    categories, currency: "EUR", today: "2026-12-10", currentKey: "2026-12",
    range: { start: "2026-12-01", end: "2026-12-31" },
    monthOf: (date: string) => date.slice(0, 7),
  };
  const limit = (categoryId: string, amountCents: number, month = "2026-12-01") => ({ categoryId, amountCents, month, active: true, forecast: "variable" as const });
  const debit = (date: string, amountCents: number, currency = "EUR"): SpendingTransaction => ({
    id: date, date, amountCents, currency, kind: "expense", categoryId: "groceries", merchant: "Market",
  });
  const upcoming = [{ categoryId: "groceries", amountCents: 4_000, due: "2026-12-15", label: "Planned payment" }];

  it("uses the larger overlapping reserve without adding the parent and children together", () => {
    const result = forecastVariableSpending({
      ...base, upcoming,
      budgets: [limit("daily", 30_000), limit("groceries", 24_000), limit("restaurants", 7_000)],
      transactions: [debit("2026-12-03", -5_000), debit("2026-12-04", 1_000), debit("2026-12-05", -50_000, "USD")],
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ id: "daily", limitCents: 30_000, spentCents: 4_000 });
    expect(result.remainingCents).toBe(23_000);
  });

  it("uses the last three months' average even with a higher limit, net of refunds and fixed payments", () => {
    const result = forecastVariableSpending({
      ...base, upcoming, budgets: [limit("groceries", 80_000)],
      transactions: [
        debit("2026-08-03", -90_000), debit("2026-09-03", -10_000),
        debit("2026-10-03", -40_000), debit("2026-11-03", -40_000),
        debit("2026-12-03", -10_000), debit("2026-12-04", 2_000),
        debit("2026-12-24", -40_000),
      ],
    });
    expect(result.rows.find((row) => row.id === "groceries")).toMatchObject({
      typicalCents: 30_000, limitCents: 80_000, spentCents: 8_000, remainingCents: 18_000,
    });
  });

  it("reserves nothing after the average is reached, or without history or a limit", () => {
    const transactions = [debit("2026-12-03", -20_000)];
    expect(forecastVariableSpending({ ...base, upcoming: [], budgets: [], transactions }).remainingCents).toBe(0);
    expect(forecastVariableSpending({
      ...base, upcoming: [], budgets: [limit("groceries", 40_000)],
      transactions: [debit("2026-11-03", -20_000), ...transactions],
    }).remainingCents).toBe(0);
  });

  it("smooths the historical remainder for any budgeted category, excluding its scheduled bills", () => {
    const categoryId = "gifts";
    const result = forecastVariableSpending({
      ...base,
      categories: [...categories, { id: categoryId, name: "Cadeaux" }],
      budgets: [{ ...limit(categoryId, 20_000), forecast: "fixed" }],
      transactions: [
        { ...debit("2026-11-03", -15_000), categoryId },
        { ...debit("2026-12-03", -4_000), categoryId },
      ],
      upcoming: [{ ...upcoming[0], categoryId }],
    });
    expect(result.rows.find(({ id }) => id === categoryId)).toMatchObject({
      typicalCents: 15_000, spentCents: 4_000, remainingCents: 7_000,
    });
    expect(result.remainingCents).toBe(7_000);
  });

  it("prorates active limits for a pay cycle across New Year", () => {
    const result = forecastVariableSpending({
      ...base, today: "2027-01-03", currentKey: "2027-01",
      range: { start: "2026-12-25", end: "2027-01-10" }, monthOf: () => "2027-01",
      budgets: [limit("groceries", 31_000)],
      upcoming: [], transactions: [],
    });
    expect(result.remainingCents).toBe(17_000);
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
