import { describe, expect, it } from "vitest";
import { monthLedger } from "./monthLedger";
import { SpendingTransaction } from "./spending";

function row(date: string, amountCents: number, kind: "income" | "expense"): SpendingTransaction {
  return { id: date + amountCents, date, amountCents, kind, categoryId: null, merchant: "Shop", currency: "EUR" };
}

describe("month ledger", () => {
  it("sums income and spending and names the sharpest change", () => {
    const ledger = monthLedger({
      months: ["2026-06", "2026-07"],
      currency: "EUR",
      monthOf: (date) => date.slice(0, 7),
      transactions: [
        row("2026-06-02", 10000, "income"),
        row("2026-06-03", -4000, "expense"),
        row("2026-07-02", 2000, "income"),
        row("2026-07-04", -9000, "expense"),
      ],
    });
    expect(ledger?.rows[0]).toEqual({ month: "2026-06", incomeCents: 10000, spentCents: 4000, netCents: 6000 });
    expect(ledger?.rows[1].netCents).toBe(-7000);
    expect(ledger?.netCents).toBe(-1000);
    expect(ledger?.best.month).toBe("2026-06");
    expect(ledger?.worst.month).toBe("2026-07");
    expect(ledger?.averageCents).toBe(-500);
    expect(ledger?.change).toEqual({ cents: -13000, from: "2026-06", to: "2026-07" });
  });
});
