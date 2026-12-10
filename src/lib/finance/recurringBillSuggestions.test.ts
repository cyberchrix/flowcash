import { describe, expect, it } from "vitest";
import { readRecurringBillSuggestions, recurringBillCandidates } from "./recurringBillSuggestions";

const payment = (id: string, date: string, cents: number, label: string) => ({
  id,
  transaction_date: date,
  amount_cents: -cents,
  kind: "expense",
  currency: "EUR",
  full_label: label,
});

describe("recurring bill suggestions", () => {
  it("keeps price changes while excluding bills already set up and redacting payment references", () => {
    const rows = [
      payment("private-id-a", "2026-11-06", 990, "CARTE STREAMING contact@example.test"),
      payment("private-id-b", "2026-12-07", 1190, "CARTE STREAMING 123456789"),
      payment("private-id-c", "2026-11-10", 1200, "PRLV SEPA MOBILE"),
      payment("private-id-d", "2026-12-10", 1200, "PRLV SEPA MOBILE"),
    ];
    expect(recurringBillCandidates(rows, [{ label: "Mobile", amountCents: 1200, day: 10 }])).toEqual([{
      label: "Streaming",
      payments: [{ date: "2026-12-07", cents: 1190, categoryId: null }, { date: "2026-11-06", cents: 990, categoryId: null }],
    }]);
  });

  it("suggests the other contracts of a creditor already scheduled, and keeps PayPal as an intermediary", () => {
    const rows = [
      payment("a", "2026-10-06", 12000, "PRLV SEPA FRANFINANCE RUM: ABC-120"),
      payment("b", "2026-11-06", 12000, "PRLV SEPA SOGEFINANC RUM: ABC-120"),
      payment("c", "2026-10-30", 28895, "PRLV SEPA FRANFINANCE"),
      payment("d", "2026-11-30", 28895, "PRLV SEPA FRANFINANCE"),
      payment("e", "2026-10-21", 1700, "PRLV SEPA PAYPAL"),
      payment("f", "2026-11-21", 1700, "PRLV SEPA PAYPAL"),
    ];
    const candidates = recurringBillCandidates(rows, [{ label: "Franfinance", amountCents: 12000, day: 5 }]);
    expect(candidates.map(({ label, payments }) => [label, payments[0].cents])).toEqual([["Franfinance", 28895], ["PayPal", 1700]]);
  });

  it("uses only the selected real merchants and latest posted amounts", () => {
    const candidates = [{ label: "Subscription", payments: [{ date: "2026-12-07", cents: 1190, categoryId: null }] }];
    expect(readRecurringBillSuggestions({ indices: [1, 0, "0", 0], label: "Invented", cents: 9999 }, candidates)).toEqual([
      { label: "Subscription", amountCents: 1190, lastDate: "2026-12-07", intervalMonths: null, categoryId: null },
    ]);
  });

  it("carries a category and the observed quarterly frequency into the suggestion", () => {
    const candidates = [{
      label: "Service",
      payments: [
        { date: "2026-12-07", cents: 1190, categoryId: "services" },
        { date: "2026-09-06", cents: 990, categoryId: "services" },
        { date: "2026-06-07", cents: 990, categoryId: null },
      ],
    }];
    expect(readRecurringBillSuggestions({ indices: [0] }, candidates)[0]).toMatchObject({
      amountCents: 1190, intervalMonths: 3, categoryId: "services",
    });
  });
});
