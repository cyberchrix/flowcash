import { describe, expect, it } from "vitest";
import { SpendingTransaction } from "./spending";
import {
  fundedMonthKey,
  importedBankOpening,
  monthFlowsFromTransactions,
  openingBalanceCents,
  openingAccountKey,
  openingRecordsForAccount,
  openingHistoryStart,
  parseOpeningInput,
  salaryLeftCents,
} from "./openingBalance";

const flow = (incomeCents: number, netSpendCents: number) => ({ incomeCents, netSpendCents });

describe("opening balance", () => {
  it("uses the imported opening only for its account and preserves default-account history", () => {
    const main = openingAccountKey("1234\0Main");
    const secondary = openingAccountKey("5678\0Secondary");
    const openings = [
      { month: "2026-11", amountCents: 50000 },
      { month: "2026-12", amountCents: 30000 },
      { month: "2026-12", amountCents: 0, accountKey: main },
      { month: "2026-12", amountCents: -5000, accountKey: secondary },
    ];
    expect(main).not.toContain("\0");
    expect([...openingRecordsForAccount(openings, main, true).values()].map(({ month, amountCents }) => [month, amountCents]))
      .toEqual([["2026-11", 50000], ["2026-12", 0]]);
    expect([...openingRecordsForAccount(openings, secondary, false).values()].map(({ month, amountCents }) => [month, amountCents]))
      .toEqual([["2026-12", -5000]]);
  });

  it("keeps the available balance equal to the bank amount on import and applies later debits once", () => {
    const row = (date: string, amountCents: number, kind: SpendingTransaction["kind"]): SpendingTransaction =>
      ({ id: date, date, amountCents, kind, currency: "EUR", categoryId: null, merchant: "" });
    const rows = [row("2026-12-01", 275854, "income"), row("2026-12-07", -239506, "expense")];
    const opening = importedBankOpening(-20273, "2026-12-10", rows, new Set(), "EUR", "calendar");
    const overrides = new Map([[opening.month, opening.amountCents]]);
    expect(opening).toEqual({ month: "2026-12", amountCents: -56621, bankBalanceCents: -20273 });
    expect(salaryLeftCents(opening.month, monthFlowsFromTransactions(rows, new Set(), "EUR", "calendar"), overrides)).toBe(-20273);
    const refreshed = [...rows, row("2026-12-11", -1000, "expense")];
    expect(salaryLeftCents(opening.month, monthFlowsFromTransactions(refreshed, new Set(), "EUR", "calendar"), overrides)).toBe(-21273);
  });

  it("uses the entered amount as the opening before adding the funded month's cash flow", () => {
    const row = (date: string, amountCents: number, kind: SpendingTransaction["kind"], currency = "EUR"): SpendingTransaction =>
      ({ id: date, date, amountCents, kind, currency, categoryId: kind === "income" ? "salary" : null, merchant: "" });
    const salaryIds = new Set(["salary"]);
    const rows = [
      row("2026-12-27", 150000, "income"),
      row("2026-12-28", -20000, "expense"),
      row("2026-12-29", 5000, "expense"),
      row("2026-12-30", -50000, "transfer"),
      row("2026-12-31", -8000, "expense", "USD"),
      row("2026-12-01", -10000, "expense"),
    ];
    const opening = parseOpeningInput("-100,00")!;
    const month = "2027-01";
    const overrides = new Map([[month, opening]]);
    const flows = monthFlowsFromTransactions(rows, salaryIds, "EUR");
    expect(openingBalanceCents(month, flows, overrides)).toBe(-10000);
    expect(salaryLeftCents(month, flows, overrides)).toBe(125000);
  });

  it("accepts a zero balance even when there are no operations this month", () => {
    expect(openingBalanceCents("2026-12", new Map(), new Map([["2026-12", 0]]))).toBe(0);
  });

  it("carries a negative leftover into the next month", () => {
    const flows = new Map([
      ["2026-11", flow(0, 20000)],
      ["2026-12", flow(470000, 410000)],
    ]);
    const overrides = new Map<string, number>();

    expect(openingBalanceCents("2026-11", flows, overrides)).toBe(0);
    expect(salaryLeftCents("2026-11", flows, overrides)).toBe(-20000);
    expect(openingBalanceCents("2026-12", flows, overrides)).toBe(-20000);
    expect(salaryLeftCents("2026-12", flows, overrides)).toBe(40000);
  });

  it("uses a manual opening and carries that result forward", () => {
    const flows = new Map([
      ["2026-11", flow(0, 20000)],
      ["2026-12", flow(470000, 410000)],
    ]);
    const overrides = new Map([["2026-12", -35000]]);

    expect(openingBalanceCents("2026-12", flows, overrides)).toBe(-35000);
    expect(salaryLeftCents("2026-12", flows, overrides)).toBe(25000);
    expect(openingBalanceCents("2027-01", flows, overrides)).toBe(25000);
  });

  it("carries only the previous month, not the cumulative history", () => {
    const flows = new Map([
      ["2026-05", flow(0, 500000)],
      ["2026-10", flow(100000, 110000)],
      ["2026-11", flow(470000, 410000)],
    ]);
    const overrides = new Map<string, number>();

    expect(openingBalanceCents("2026-11", flows, overrides)).toBe(-10000);
    expect(salaryLeftCents("2026-11", flows, overrides)).toBe(50000);
    expect(openingBalanceCents("2026-12", flows, overrides)).toBe(50000);
    expect(openingBalanceCents("2027-02", flows, new Map([["2026-12", -35000]]))).toBe(0);
  });

  it("starts the next month from the previous salary left", () => {
    const flows = new Map([
      ["2026-09", flow(0, 177064)],
      ["2026-10", flow(0, 119429)],
      ["2026-11", flow(81954, 0)],
      ["2026-12", flow(275846, 0)],
    ]);
    const overrides = new Map<string, number>();

    expect(openingBalanceCents("2026-10", flows, overrides)).toBe(-177064);
    expect(openingBalanceCents("2026-11", flows, overrides)).toBe(-119429);
    expect(salaryLeftCents("2026-11", flows, overrides)).toBe(-37475);
    expect(openingBalanceCents("2026-12", flows, overrides)).toBe(-37475);
    expect(salaryLeftCents("2026-12", flows, overrides)).toBe(238371);
    expect(openingBalanceCents("2027-01", flows, overrides)).toBe(238371);
  });

  it("loads the months a salary-left carry needs", () => {
    expect(openingHistoryStart("2026-12")).toBe("2026-09-25");
    expect(openingHistoryStart("2026-11")).toBe("2026-09-25");
    expect(openingHistoryStart("2026-08")).toBe("2026-06-25");
  });

  it("assigns a late salary to the funded month", () => {
    const salaryIds = new Set(["salary"]);
    const pay = (date: string, kind: SpendingTransaction["kind"] = "income"): SpendingTransaction => ({
      id: date,
      date,
      amountCents: kind === "income" ? 100 : -100,
      kind,
      categoryId: kind === "income" ? "salary" : "food",
      merchant: "KINGFISHER",
      currency: "EUR",
    });
    expect(fundedMonthKey(pay("2026-10-28"), salaryIds)).toBe("2026-11");
    expect(fundedMonthKey(pay("2026-11-10", "expense"), salaryIds)).toBe("2026-11");
    expect(fundedMonthKey(pay("2026-11-26"), salaryIds)).toBe("2026-12");

    const flows = monthFlowsFromTransactions([
      pay("2026-10-28"),
      pay("2026-11-10", "expense"),
      pay("2026-11-26"),
    ], salaryIds, "EUR");
    expect(flows.get("2026-11")).toEqual({ incomeCents: 100, netSpendCents: 100 });
    expect(flows.get("2026-12")).toEqual({ incomeCents: 100, netSpendCents: 0 });

    const aroundPayday = monthFlowsFromTransactions([
      pay("2026-10-28"),
      pay("2026-11-25", "expense"),
      pay("2026-11-26", "expense"),
      pay("2026-11-26"),
    ], salaryIds, "EUR");
    expect(aroundPayday.get("2026-11")).toEqual({ incomeCents: 100, netSpendCents: 100 });
    expect(aroundPayday.get("2026-12")).toEqual({ incomeCents: 100, netSpendCents: 100 });
  });

  it("parses a corrected opening and treats a blank value as automatic", () => {
    expect(parseOpeningInput("-200,50")).toBe(-20050);
    expect(parseOpeningInput("")).toBeNull();
    expect(() => parseOpeningInput("abc")).toThrow();
  });
});
