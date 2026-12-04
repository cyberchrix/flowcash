import { describe, expect, it } from "vitest";
import { buildGuestSeed } from "./data";

describe("guest data", () => {
  it("builds a current salary month with posted and upcoming charges", () => {
    const seed = buildGuestSeed(new Date(2026, 11, 4));
    const salary = seed.transactions.filter((row) => row.normalized_merchant === "KINGFISHER");
    expect(salary.map((row) => row.transaction_date)).toContain("2026-11-26");
    expect(seed.transactions.some((row) => row.transaction_date === "2026-12-03" && row.normalized_merchant === "CREDIT CONSO")).toBe(true);
    expect(seed.transactions.some((row) => row.normalized_merchant === "LOYER")).toBe(false);
    expect(seed.expenses.filter((expense) => expense.active !== false)).toHaveLength(10);
    expect(seed.openings).toEqual([{ month: "2026-12", amountCents: 45000 }]);
    expect(seed.settings.salary_net).toBe(2450);
  });
});
