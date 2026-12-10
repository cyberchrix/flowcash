import { describe, expect, it } from "vitest";
import { fixedChargeStatus, fixedPlannedCents } from "./budget";
import { chargesFromExpenses } from "./periodOutlook";
import { detectRecurringDebits } from "./recurringDebits";

const debit = (date: string, label = "PRÉLÈVEMENT EUROPÉEN 123 DE ORANGE SA ID FR00ZZZ123", amount = -2999) => ({
  id: date,
  transaction_date: date,
  full_label: label,
  amount_cents: amount,
  kind: "expense",
  currency: "EUR",
});

describe("detectRecurringDebits", () => {
  it("uses stable monthly direct debits and recognizes the latest one as already paid", () => {
    const rows = [{ ...debit("2026-11-06"), category_id: "phone" }, debit("2026-12-07")];
    const [charge] = detectRecurringDebits(rows, "2026-12-10");
    expect(charge).toMatchObject({ label: "Orange", amountCents: 2999, day: 6, sourceId: "2026-11-06", interval: 1, anchorMonth: "2026-12-01", categoryId: "phone" });
    const planned = chargesFromExpenses([{
      amount: charge.amountCents / 100,
      category_id: charge.categoryId,
      expense_date: "2026-12-06",
      expense_type: "fixed_recurring",
      label: charge.label,
      match_pattern: charge.label,
      match_mode: "merchant",
    }]);
    const status = fixedChargeStatus(planned, { start: "2026-12-01", end: "2026-12-31" }, [{
      date: rows[1].transaction_date,
      amountCents: rows[1].amount_cents,
      kind: "expense",
      categoryId: null,
      merchant: rows[1].full_label,
    }]);
    expect(status.upcoming).toHaveLength(0);
    expect(status.paid).toHaveLength(1);
    expect(fixedChargeStatus(planned, { start: "2026-12-01", end: "2026-12-31" }, [{
      date: rows[1].transaction_date,
      amountCents: rows[1].amount_cents,
      kind: "expense",
      categoryId: "phone",
      merchant: "Other provider",
    }]).paid).toHaveLength(0);
  });

  it("rejects card purchases, changing amounts, stale debits and ambiguous payment intermediaries", () => {
    const november = "2026-11-06";
    const december = "2026-12-07";
    const rows = [
      debit(november, "CARTE TEXACO"), debit(december, "CARTE TEXACO"),
      debit(november, "PRLV SEPA EDF", -6900), debit(december, "PRLV SEPA EDF", -7100),
      debit("2026-08-06"), debit("2026-09-07"),
      debit(november, "PRLV SEPA PAYPAL"), debit(december, "PRLV SEPA PAYPAL"),
      { ...debit(november, "PRLV SEPA ALIMENTATION"), bank_subcategory: "Courses" },
      { ...debit(december, "PRLV SEPA ALIMENTATION"), bank_subcategory: "Courses" },
    ];
    expect(detectRecurringDebits(rows, "2026-12-10")).toEqual([]);
  });

  it("clamps end-of-month debits to the last day when both observations are at month end", () => {
    const rows = [debit("2027-01-29", "DIRECT DEBIT INSURANCE"), debit("2027-02-26", "DIRECT DEBIT INSURANCE")];
    expect(detectRecurringDebits(rows, "2027-03-01")).toMatchObject([
      { label: "Insurance", amountCents: 2999, day: 26, sourceId: "2027-01-29", interval: 1, anchorMonth: "2027-02-01", categoryId: null },
    ]);
    const monthEndRows = [debit("2027-01-31"), debit("2027-02-28")];
    expect(detectRecurringDebits(monthEndRows, "2027-03-01")[0].day).toBe(31);
  });

  it("recognizes a short creditor name as a full word when settling the bill", () => {
    const [charge] = detectRecurringDebits(
      [debit("2026-11-06", "PRLV SEPA EDF"), debit("2026-12-07", "PRLV SEPA EDF")],
      "2026-12-10",
    );
    expect(charge.aliases).toEqual(["Edf"]);
    const planned = chargesFromExpenses([{
      amount: charge.amountCents / 100,
      category_id: null,
      expense_date: "2026-12-06",
      label: charge.label,
    }]);
    const posted = { date: "2026-12-07", amountCents: -2999, kind: "expense", categoryId: null, merchant: "PRLV SEPA EDF" };
    const period = { start: "2026-12-01", end: "2026-12-31" };
    expect(fixedChargeStatus(planned, period, [posted]).paid).toHaveLength(1);
    expect(fixedChargeStatus(planned, period, [{ ...posted, merchant: "REDFOO" }]).paid).toHaveLength(0);
  });

  it("recognizes quarterly card payments and reserves only their actual due months", () => {
    const rows = [
      debit("2026-04-04", "CARTE X1234 04/04 STREAMING 29,99 EUR"),
      debit("2026-07-04", "CARTE X1234 04/07 STREAMING 29,99 EUR"),
      debit("2026-10-04", "CARTE X1234 04/10 STREAMING 29,99 EUR"),
    ];
    const [charge] = detectRecurringDebits(rows, "2026-12-10");
    expect(charge).toMatchObject({ label: "Streaming", interval: 3, anchorMonth: "2026-10-01" });
    const planned = chargesFromExpenses([{
      amount: charge.amountCents / 100,
      category_id: null,
      expense_date: "2026-10-04",
      label: charge.label,
      recurrence_months: charge.interval,
      recurrence_anchor_month: charge.anchorMonth,
    }]);
    expect(fixedPlannedCents(planned, { start: "2026-12-01", end: "2026-12-31" }).cents).toBe(0);
    expect(fixedPlannedCents(planned, { start: "2027-01-01", end: "2027-04-30" }).cents).toBe(5998);
  });

  it("merges aliases on one mandate and recognizes different loans through the end of the month", () => {
    const rows = [
      debit("2026-09-05", "PRLV SEPA FRANFINANCE EXPRESSO RUM: ABC-120", -12000),
      debit("2026-10-06", "PRLV SEPA SOGEFINANC RUM: ABC-120", -12000),
      debit("2026-11-05", "PRLV SEPA FRANFINANCE EXPRESSO RUM: ABC-120", -12000),
      debit("2026-12-07", "PRLV SEPA SOGEFINANC RUM: ABC-120", -12000),
      debit("2026-10-20", "PRLV SEPA FRANFINANCE RUM: ABC-238", -23895),
      debit("2026-11-20", "PRLV SEPA FRANFINANCE ALTERNA RUM: ABC-238", -23895),
      debit("2026-10-30", "PRLV SEPA FRANFINANCE", -28895),
      debit("2026-11-30", "PRLV SEPA FRANFINANCE", -28895),
      debit("2026-09-06", "PRLV SEPA FRANFINANCE", -29660),
      debit("2026-10-06", "PRLV SEPA FRANFINANCE", -29660),
    ];
    const charges = detectRecurringDebits(rows, "2026-12-10");
    expect(charges.map(({ amountCents, day }) => [amountCents, day])).toEqual([[12000, 5], [23895, 20], [28895, 31]]);
    expect(new Set(charges.map(({ key }) => key)).size).toBe(3);
    const planned = chargesFromExpenses(charges.map((charge) => ({
      amount: charge.amountCents / 100,
      category_id: null,
      expense_date: `2026-12-${String(charge.day).padStart(2, "0")}`,
      label: charge.label,
      match_pattern: charge.aliases.join("\n"),
      match_mode: "merchant",
    })));
    const status = fixedChargeStatus(planned, { start: "2026-12-01", end: "2026-12-31" }, [{
      date: "2026-12-07", amountCents: -12000, kind: "expense", categoryId: null, merchant: "PRLV SEPA SOGEFINANC",
    }]);
    expect(status.paid.map(({ amountCents }) => amountCents)).toEqual([12000]);
    expect(status.upcoming.map(({ amountCents }) => amountCents)).toEqual([23895, 28895]);
  });

  it("uses an observed mandate for any creditor and keeps two mandates separate even when amount and day match", () => {
    const observations = [
      { ...debit("2026-11-06", "PRLV SEPA Exemple Habitat RUM: LOC-4812", -4500), id: "p1" },
      { ...debit("2026-12-07", "PRLV SEPA Exemple Gestion RUM: LOC-4812", -4500), id: "p2" },
      { ...debit("2026-11-06", "PRLV SEPA Exemple Gestion RUM: LOC-5112", -4500), id: "p3" },
      { ...debit("2026-12-07", "PRLV SEPA Exemple Gestion RUM: LOC-5112", -4500), id: "p4" },
    ];
    const charges = detectRecurringDebits(observations, "2026-12-10");
    expect(charges.map(({ aliases, operationIds }) => ({ aliases, operationIds }))).toEqual([
      { aliases: ["Exemple Gestion", "Exemple Habitat"], operationIds: ["p2", "p1"] },
      { aliases: ["Exemple Gestion"], operationIds: ["p4", "p3"] },
    ]);
    expect(new Set(charges.map(({ key }) => key)).size).toBe(2);
    expect(JSON.stringify(charges)).not.toContain("LOC-4812");
  });
});
