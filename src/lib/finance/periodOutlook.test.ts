import { describe, expect, it } from "vitest";
import { chargesFromExpenses, periodOutlook } from "./periodOutlook";
import { fixedChargeStatus, legacyVariableLimits } from "./budget";

describe("period outlook", () => {
  it("keeps end-of-month bills in the forecast after the bank history has been cleared", () => {
    const charges = chargesFromExpenses([
      { category_id: null, label: "Crédit", amount: 288.95, expense_date: "2026-12-30" },
    ]);
    const result = periodOutlook({
      transactions: [], charges, openings: { "2026-12": 50000 }, categories: [],
      monthStart: "salary", today: "2026-12-10", period: "2026-12", applySharedSettings: true,
    });
    expect(result.upcomingCents).toBe(28895);
    expect(result.forecastCents).toBe(21105);
  });

  it("only lists unpaid fixed bills in the scheduled operations preview", () => {
    const fuel = { category_id: "fuel", label: "Essence", amount: 170, expense_date: "2026-12-23" };
    const groceries = { category_id: "groceries", label: "Courses", amount: 250, expense_date: "2026-12-23" };
    const charges = chargesFromExpenses([
      { ...fuel, expense_type: "variable" },
      { ...fuel, expense_type: "fixed_recurring" },
      { ...groceries, expense_type: "fixed_recurring" },
      { ...groceries, expense_type: "fixed_once" },
      { ...fuel, label: "Facture carte carburant", expense_type: "fixed_once" },
      { category_id: "rent", label: "Loyer", amount: 700, expense_date: "2026-12-08", expense_type: "fixed_recurring" },
      { category_id: "phone", label: "Téléphone", amount: 20, expense_date: "2026-12-07", expense_type: "fixed_recurring" },
    ]);
    const { upcoming } = fixedChargeStatus(charges, { start: "2026-12-01", end: "2026-12-31" }, [
      { categoryId: "phone", merchant: "Téléphone", date: "2026-12-07", amountCents: -2_000, kind: "expense" },
    ]);
    expect(upcoming.map(({ label, amountCents }) => ({ label, amountCents }))).toEqual([
      { label: "Loyer", amountCents: 70_000 },
      { label: "Facture carte carburant", amountCents: 17_000 },
    ]);
  });

  it("keeps explicitly scheduled charges fixed in categories that also have variable spending", () => {
    const expenses = [
      { category_id: "restaurants", amount: 25, expense_type: "fixed_recurring", expense_date: "2026-12-10" },
      { category_id: "restaurants", amount: 120, expense_type: "variable", expense_date: "2026-12-01" },
      { category_id: "restaurants", amount: 15.5, expense_type: "variable", expense_date: "2026-12-02" },
      { category_id: "restaurants", amount: 99, currency: "USD", expense_type: "variable", expense_date: "2026-12-03" },
      { category_id: "restaurants", amount: 99, active: false, expense_type: "variable", expense_date: "2026-12-04" },
    ];
    expect(chargesFromExpenses(expenses).map((charge) => charge.type)).toEqual([
      "fixed_recurring", "variable", "variable", "variable",
    ]);
    expect(legacyVariableLimits(expenses, "EUR")).toEqual([{ categoryId: "restaurants", amountCents: 13_550 }]);
  });

  it("matches the home balance: opening plus income, minus posted spending, upcoming charges and variable spending", () => {
    const outlook = periodOutlook({
      today: "2026-12-06",
      period: "2026-12",
      monthStart: "calendar",
      applySharedSettings: true,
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

  it("keeps a transfer-only secondary account free of the main account's opening, bills and budgets", () => {
    const outlook = periodOutlook({
      today: "2026-12-06",
      period: "2026-12",
      monthStart: "calendar",
      applySharedSettings: false,
      openings: { "2026-12": -70000 },
      categories: [{ id: "groceries", name: "Courses" }],
      charges: [{ categoryId: "rent", amountCents: 90_000, type: "fixed_recurring", active: true, day: 23, onceMonth: null }],
      budgets: [{ categoryId: "groceries", month: "2026-12-01", amountCents: 12_000, active: true, forecast: "variable" }],
      transactions: [
        { id: "1", date: "2026-09-03", amountCents: -5_000, kind: "transfer", categoryId: null, merchant: "Transfer", currency: "EUR" },
        { id: "2", date: "2026-09-03", amountCents: 5_000, kind: "transfer", categoryId: null, merchant: "Transfer", currency: "EUR" },
      ],
    });
    expect(outlook).toMatchObject({ openingCents: 0, currentCents: 0, upcomingCents: 0, variableCents: 0, forecastCents: 0 });
  });

  it("combines a category limit with a fixed charge without counting the charge twice", () => {
    const outlook = periodOutlook({
      today: "2026-12-06", period: "2026-12", monthStart: "calendar", applySharedSettings: true,
      openings: { "2026-12": 30_000 }, categories: [{ id: "groceries", name: "Alimentation" }],
      charges: [
        { categoryId: "groceries", active: true, amountCents: 99_000, day: 1, onceMonth: null, type: "variable" },
        { categoryId: "groceries", active: true, amountCents: 3_000, day: 20, onceMonth: null, type: "fixed_recurring" },
      ],
      budgets: [{ categoryId: "groceries", month: "2026-12-01", amountCents: 12_000, active: true, forecast: "variable" }],
      transactions: [{ id: "1", date: "2026-12-02", amountCents: -4_000, kind: "expense", categoryId: "groceries", merchant: "Market", currency: "EUR" }],
    });
    expect(outlook).toMatchObject({ currentCents: 26_000, upcomingCents: 3_000, variableCents: 5_000, forecastCents: 18_000 });
  });
});
