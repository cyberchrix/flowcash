import { describe, expect, it } from "vitest";
import { budgetRisks } from "./budgetRisk";
import { categoryAllowanceCents, type PlannedCharge } from "./budget";
import type { SpendingTransaction } from "./spending";

const categories = [{ id: "food", parentId: null }, { id: "groceries", parentId: "food" }];
const range = { start: "2026-12-01", end: "2026-12-10" };
const budget = { categoryId: "food", month: "2026-12-01", amountCents: 6_200, active: true, forecast: "variable" as const };

function debit(id: string, day: string, amountCents: number, overrides: Partial<SpendingTransaction> = {}): SpendingTransaction {
  return { id, date: `2026-12-${day}`, amountCents, kind: "expense", categoryId: "groceries", merchant: id, currency: "EUR", ...overrides };
}

function charge(day: number, amountCents: number, label: string): PlannedCharge {
  return { categoryId: "groceries", amountCents, label, active: true, type: "fixed_recurring", day, onceMonth: null };
}

function calculate(overrides: Partial<Parameters<typeof budgetRisks>[0]> = {}) {
  return budgetRisks({
    range, today: "2026-12-05", currency: "EUR", categories, budgets: [budget],
    transactions: [], charges: [], includeUpcoming: true, ...overrides,
  });
}

describe("budget risks", () => {
  it("shows watched spending in priority order even without a complete limit", () => {
    const result = calculate({
      watchedIds: ["groceries", "food"],
      transactions: [debit("purchase", "02", -1_000), debit("refund", "03", 200)],
    });
    expect(result.watched).toEqual([
      { categoryId: "groceries", categoryIds: ["groceries"], spentCents: 800, limitCents: null, monthlyLimitCents: null },
      { categoryId: "food", categoryIds: ["food", "groceries"], spentCents: 800, limitCents: 2_000, monthlyLimitCents: 6_200 },
    ]);
    expect(result.alerts).toEqual([]);
  });

  it("uses net posted spending and projects the first day strictly over the prorated limit", () => {
    const transactions = [
      debit("first", "01", -1_000), debit("second", "02", -1_000), debit("refund", "03", 500),
      debit("foreign", "04", -10_000, { currency: "USD" }),
      debit("transfer", "04", -10_000, { kind: "transfer" }),
      debit("future", "06", -10_000),
    ];
    expect(calculate({ transactions }).alerts).toEqual([{
      categoryId: "food", categoryIds: ["food", "groceries"], spentCents: 1_500, limitCents: 2_000,
      excessCents: 1_000, projectedDate: "2026-12-07", monthlyLimitCents: 6_200,
    }]);
  });

  it("prorates active budgets across the year boundary and flags missing coverage", () => {
    const period = { start: "2026-12-25", end: "2027-01-10" };
    const december = { ...budget, amountCents: 31_000 };
    const january = { ...december, month: "2027-01-01" };
    const params = {
      range: period, today: "2026-12-29",
      transactions: [debit("large", "26", -17_500)],
    };
    expect(calculate({ ...params, budgets: [december, january] }).alerts[0]).toMatchObject({
      limitCents: 17_000, excessCents: 500, projectedDate: null,
    });
    expect(calculate({ ...params, budgets: [january] }).alerts[0]).toMatchObject({
      limitCents: 17_000, excessCents: 500, projectedDate: null,
    });
    expect(calculate({ ...params, watchedIds: ["food"], budgets: [december, { ...january, active: false }] })).toMatchObject({
      alerts: [], hasBudget: false, incompleteBudget: true,
      watched: [{ limitCents: null, partialLimit: { cents: 7_000, missingMonths: ["2027-01-01"] } }],
    });
  });

  it("counts matched bills once and keeps unassigned future bills off secondary accounts", () => {
    const budgets = [{ ...budget, amountCents: 18_600 }];
    const transactions = [debit("insurance", "02", -4_000), debit("market", "03", -200), debit("store", "04", -200)];
    const charges = [charge(2, 4_000, "insurance"), charge(8, 2_000, "subscription")];
    expect(calculate({ budgets, transactions, charges }).alerts[0]).toMatchObject({
      spentCents: 4_400, limitCents: 6_000, projectedDate: "2026-12-08", excessCents: 800,
    });
    expect(calculate({ budgets, transactions, charges, includeUpcoming: false }).alerts).toEqual([]);
  });

  it("reports known bills early but waits for sufficient observations before extrapolating", () => {
    const transactions = [debit("first", "01", -1_500)];
    expect(calculate({ today: "2026-12-02", transactions })).toMatchObject({ alerts: [], insufficientHistory: true });
    expect(calculate({ today: "2026-12-02", transactions, charges: [charge(8, 600, "bill")] }).alerts[0])
      .toMatchObject({ projectedDate: "2026-12-08", excessCents: 100 });
  });

  it("treats a zero budget as an active limit and hides predictions outside the period", () => {
    const budgets = [{ ...budget, amountCents: 0 }];
    const transactions = [debit("first", "01", -100)];
    expect(calculate({ budgets, transactions }).alerts[0]).toMatchObject({ limitCents: 0, excessCents: 100, projectedDate: null });
    expect(calculate({ budgets, transactions, today: "2026-12-11" }).alerts).toEqual([]);
  });

  it("reports a subcategory's own limit when the parent also has a budget", () => {
    const budgets = [budget, { ...budget, categoryId: "groceries", amountCents: 3_100 }];
    const transactions = [debit("first", "01", -1_500)];
    expect(calculate({ budgets, transactions }).alerts).toEqual([{
      categoryId: "groceries", categoryIds: ["groceries"], spentCents: 1_500,
      limitCents: 1_000, excessCents: 500, projectedDate: null, monthlyLimitCents: 3_100,
    }]);
  });

  it("counts a child in the overall allowance for months without a parent limit", () => {
    const parents = new Map([["food", null], ["groceries", "food"], ["other", null]]);
    const december = { ...budget, amountCents: 31_000 };
    const january = { ...december, month: "2027-01-01" };
    const budgets = [
      december,
      { ...january, active: false },
      { ...december, categoryId: "groceries" },
      { ...january, categoryId: "groceries" },
      { ...december, categoryId: "other", active: false },
      { ...january, categoryId: "other", amountCents: 6_200 },
    ];
    expect(categoryAllowanceCents(budgets, { start: "2026-12-25", end: "2027-01-10" }, parents)).toBe(19_000);
  });
});
