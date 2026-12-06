import { describe, expect, it } from "vitest";
import { periodOutlook } from "./periodOutlook";

describe("period outlook", () => {
  it("matches the home balance: opening plus income, minus posted spending, upcoming charges and variable spending", () => {
    const outlook = periodOutlook({
      today: "2026-12-06",
      period: "2026-12",
      monthStart: "calendar",
      applyOpening: true,
      openings: { "2026-12": -70000 },
      categories: [{ id: "groceries", name: "Alimentation", nameEn: "Groceries" }],
      charges: [{
        categoryId: "rent",
        amountCents: 80000,
        type: "fixed_recurring",
        active: true,
        day: 20,
        onceMonth: null,
        label: "Loyer",
        matchPattern: null,
      }],
      transactions: [
        { id: "1", date: "2026-11-04", amountCents: -40000, kind: "expense", categoryId: "groceries", merchant: "Carrefour", currency: "EUR" },
        { id: "2", date: "2026-12-02", amountCents: 200000, kind: "income", categoryId: "salary", merchant: "Employer", currency: "EUR" },
        { id: "3", date: "2026-12-03", amountCents: -10000, kind: "expense", categoryId: "groceries", merchant: "Carrefour", currency: "EUR" },
      ],
    });
    expect(outlook.currentCents).toBe(120000);
    expect(outlook.upcomingCents).toBe(80000);
    expect(outlook.variableCents).toBe(30000);
    expect(outlook.forecastCents).toBe(10000);
  });

  it("does not apply another account's opening balance", () => {
    const outlook = periodOutlook({
      today: "2026-12-06",
      period: "2026-12",
      monthStart: "calendar",
      applyOpening: false,
      openings: { "2026-12": -70000 },
      categories: [],
      charges: [],
      transactions: [
        { id: "1", date: "2026-12-02", amountCents: 10000, kind: "income", categoryId: null, merchant: "Transfer", currency: "EUR" },
      ],
    });
    expect(outlook.openingCents).toBe(0);
    expect(outlook.currentCents).toBe(10000);
    expect(outlook.forecastCents).toBe(10000);
  });
});
