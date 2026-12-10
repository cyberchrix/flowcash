import { describe, expect, it } from "vitest";
import { budgetStatus, fixedChargeStatus, fixedPlannedCents, proratedAllowance, upcomingFixedCharges } from "./budget";
import { percentChange } from "./insights";
import { projectedSalaryLeftCents, spendingPace } from "./pace";
import { daysInMonth, isLeapYear, shiftCalendarMonths, weekRange } from "./period";
import { allocationFits, expenseStatus, planSummary, suggestLinks } from "./reconcile";
import { expectedPayday, fundedMonth, monthPeriodBounds, paydayByFundedMonth, salaryFetchStart, salaryPeriodMonth, transactionInPeriod } from "./salaryPeriod";
import { budgetHistoricalAverage, categoryAverageDelta, categoryAverageMonths, savingsByMonth, spendingCents, subscriptionCandidates, totalsFor } from "./spending";
import { SpendingTransaction } from "./spending";

const expense = (partial: Partial<SpendingTransaction>): SpendingTransaction => ({
  id: partial.id ?? "t1",
  date: partial.date ?? "2026-03-10",
  amountCents: partial.amountCents ?? -1000,
  kind: partial.kind ?? "expense",
  categoryId: partial.categoryId ?? "groceries",
  merchant: partial.merchant ?? "LIDL",
  currency: partial.currency ?? "EUR",
});

describe("category average", () => {
  it("uses at most three previous months for a category family and distinguishes missing history", () => {
    const history = [
      expense({ date: "2026-08-03", amountCents: -20_000, categoryId: "restaurants" }),
      expense({ date: "2026-09-10", amountCents: -3_000, categoryId: "restaurants" }),
      expense({ date: "2026-10-10", amountCents: -2_000, categoryId: "unrelated" }),
      expense({ date: "2026-11-10", amountCents: -5_000, categoryId: "daily" }),
      expense({ date: "2026-11-12", amountCents: 500, categoryId: "restaurants" }),
      expense({ date: "2026-11-13", amountCents: -7_000, currency: "USD", categoryId: "restaurants" }),
      expense({ date: "2026-12-01", amountCents: -50_000, categoryId: "restaurants" }),
    ];
    expect(budgetHistoricalAverage(history, "EUR", "2026-12", ["daily", "restaurants"])).toEqual({ cents: 2_500, months: 3 });
    expect(budgetHistoricalAverage(history.slice(3), "EUR", "2026-12", ["restaurants"])).toEqual({ cents: -500, months: 1 });
    expect(budgetHistoricalAverage(history.slice(-1), "EUR", "2026-12", ["restaurants"])).toBeNull();
  });
  it("compares the month with the average since the first expense", () => {
    const history = [
      expense({ id: "a", date: "2026-01-10", amountCents: -1000 }),
      expense({ id: "b", date: "2026-03-10", amountCents: -3000 }),
      expense({ id: "c", date: "2026-05-10", amountCents: -4000 }),
    ];
    const deltas = categoryAverageDelta(history, "EUR", "2026-05");
    expect(deltas.get("groceries")).toBe(3000);
  });

  it("hides the comparison on the first month", () => {
    const history = [expense({ date: "2026-05-10", amountCents: -4000 })];
    expect(categoryAverageDelta(history, "EUR", "2026-05").size).toBe(0);
  });

  it("keeps zero months in the average and marks a single large month", () => {
    const history = [
      expense({ id: "other", date: "2026-05-10", categoryId: "food", amountCents: -1000 }),
      expense({ id: "a", date: "2026-06-10", categoryId: "credit", amountCents: -10000 }),
      expense({ id: "b", date: "2026-07-06", categoryId: "credit", amountCents: -1121519 }),
      expense({ id: "c", date: "2026-08-10", categoryId: "credit", amountCents: -10000 }),
    ];
    const breakdown = categoryAverageMonths(history, "EUR", "2026-09", "credit");
    expect(breakdown.months.map((month) => month.cents)).toEqual([0, 10000, 1121519, 10000]);
    expect(breakdown.months.find((month) => month.month === "2026-07")?.outlier).toBe(true);
    expect(breakdown.months.find((month) => month.month === "2026-06")?.outlier).toBe(false);
    expect(breakdown.average).toBe(Math.round((10000 + 1121519 + 10000) / 4));
  });
});

describe("recurring charges", () => {
  it("suggests a merchant with the same amount for three months", () => {
    const history = [6, 7, 8].map((month) => expense({
      id: `disney-${month}`,
      date: `2026-${String(month).padStart(2, "0")}-12`,
      amountCents: -1399,
      merchant: "Disney Plus",
      categoryId: "subs",
    }));
    history.push(expense({ id: "fuel", date: "2026-06-02", amountCents: -6400, merchant: "Texaco" }));
    history.push(expense({ id: "fuel-2", date: "2026-07-02", amountCents: -4100, merchant: "Texaco" }));
    history.push(expense({ id: "fuel-3", date: "2026-08-02", amountCents: -8800, merchant: "Texaco" }));
    const found = subscriptionCandidates(history, "EUR", []);
    expect(found.map((item) => item.merchant)).toEqual(["Disney Plus"]);
    expect(found[0].amountCents).toBe(1399);
    expect(subscriptionCandidates(history, "EUR", [{ label: "Disney Plus", amountCents: 1399 }])).toEqual([]);
  });

  it("lists a planned charge that is still ahead and hides one already posted", () => {
    const rent = { categoryId: "rent", amountCents: 80000, type: "fixed_recurring" as const, active: true, day: 5, onceMonth: null, label: "Rent" };
    const phone = { categoryId: "phone", amountCents: 1999, type: "fixed_recurring" as const, active: true, day: 12, onceMonth: null, label: "Disney Plus" };
    const posted = [expense({ date: "2026-12-11", amountCents: -1999, merchant: "disney plus", categoryId: "phone" })];
    const period = { start: "2026-12-01", end: "2026-12-31" };
    const upcoming = upcomingFixedCharges([rent, phone], period, "2026-12-01", posted);
    expect(upcoming.map((item) => item.label)).toEqual(["Rent"]);
    // Still reserved after the due date until a matching debit is posted.
    expect(upcomingFixedCharges([rent], period, "2026-12-20", []).map((item) => item.due)).toEqual(["2026-12-07"]);
    expect(upcomingFixedCharges([rent], period, "2026-12-20", [
      expense({ date: "2026-12-07", amountCents: -80000, merchant: "Rent", categoryId: "rent" }),
    ])).toEqual([]);
    expect(upcomingFixedCharges([rent], period, "2026-12-06", []).map((item) => item.due)).toEqual(["2026-12-07"]);
  });

  it("matches bank LOCATIONS PC debits to Location PC Chris/Lucas planned charges", () => {
    const chris = { categoryId: "home", amountCents: 5200, type: "fixed_recurring" as const, active: true, day: 3, onceMonth: null, label: "Location PC Chris" };
    const lucas = { categoryId: "home", amountCents: 5999, type: "fixed_recurring" as const, active: true, day: 3, onceMonth: null, label: "Location PC Lucas" };
    const period = { start: "2026-11-28", end: "2026-12-27" };
    const posted = [
      expense({ date: "2026-12-03", amountCents: -5200, merchant: "LOCATIONS PC CHRIS", categoryId: "electronics" }),
      expense({ date: "2026-12-03", amountCents: -5999, merchant: "LOCATIONS PC", categoryId: "electronics" }),
    ];
    expect(upcomingFixedCharges([chris, lucas], period, "2026-12-06", posted)).toEqual([]);
    expect(upcomingFixedCharges([chris, lucas], period, "2026-12-06", []).map((item) => item.label)).toEqual([
      "Location PC Chris",
      "Location PC Lucas",
    ]);
  });

  it("reports the actual debit once when several planned charges could match it", () => {
    const charge = { categoryId: "insurance", amountCents: 5000, type: "fixed_recurring" as const, active: true, day: 7, onceMonth: null, label: "Zéphir" };
    const period = { start: "2026-12-01", end: "2026-12-31" };
    const posted = [expense({ date: "2026-12-08", amountCents: -5050, merchant: "ZEPHIR", categoryId: "insurance" })];
    const result = fixedChargeStatus([charge, charge], period, posted);
    expect(result.paid).toMatchObject([{ label: "Zéphir", due: "2026-12-07", postedDate: "2026-12-08", postedCents: 5050 }]);
    expect(result.upcoming).toHaveLength(1);
    expect(upcomingFixedCharges([charge, charge], period, "2026-12-08", posted)).toEqual(result.upcoming);
  });

  it("keeps a weekend due inside the salary period and drops one that lands after payday", () => {
    const insurance = { categoryId: "ins", amountCents: 30700, type: "fixed_recurring" as const, active: true, day: 5, onceMonth: null, label: "Assurance" };
    const late = { categoryId: "sub", amountCents: 999, type: "fixed_recurring" as const, active: true, day: 24, onceMonth: null, label: "Abonnement" };
    // 2026-12-05 Saturday → Monday 7th, still before payday on the 26th.
    // 2026-12-24 Thursday stays the 24th; with period ending the 25th it stays.
    // 2026-12-25 Friday period end: a Saturday the 26th debit would be after payday eve.
    const salaryPeriod = { start: "2026-11-26", end: "2026-12-25" };
    expect(upcomingFixedCharges([insurance], salaryPeriod, "2026-12-06", []).map((item) => item.due)).toEqual(["2026-12-07"]);
    expect(upcomingFixedCharges([late], salaryPeriod, "2026-12-06", []).map((item) => item.due)).toEqual(["2026-12-24"]);
    const endsOnThursday = { start: "2026-11-26", end: "2026-12-24" };
    expect(upcomingFixedCharges([
      { categoryId: "sub", amountCents: 999, type: "fixed_recurring" as const, active: true, day: 25, onceMonth: null, label: "iCloud" },
    ], endsOnThursday, "2026-12-06", []).map((item) => item.due)).toEqual([]);
  });

  it("counts a debit after the salary once when the salary month spans two calendar months", () => {
    const credit = { categoryId: "credit", amountCents: 28895, type: "fixed_recurring" as const, active: true, day: 30, onceMonth: null, label: "Crédit conso" };
    const period = { start: "2026-11-26", end: "2026-12-31" };
    expect(upcomingFixedCharges([credit], period, "2026-11-29", []).map((item) => item.due)).toEqual(["2026-11-30"]);
    expect(upcomingFixedCharges([credit], period, "2026-11-30", []).map((item) => item.due)).toEqual(["2026-11-30"]);
    expect(upcomingFixedCharges([credit], period, "2026-11-30", [
      expense({ date: "2026-11-30", amountCents: -28895, merchant: "Crédit conso", categoryId: "credit" }),
    ])).toEqual([]);
    expect(fixedPlannedCents([credit], period).cents).toBe(28895);
  });
});

describe("periods and money", () => {
  it("counts back in calendar months and clamps dates to the last day of the target month", () => {
    expect(shiftCalendarMonths("2026-12-10", -3)).toBe("2026-09-10");
    expect(shiftCalendarMonths("2026-08-31", -6)).toBe("2026-02-28");
    expect(shiftCalendarMonths("2024-05-31", -3)).toBe("2024-02-29");
  });

  it("starts weeks on Monday and spans months", () => {
    expect(weekRange("2026-03-01", 1)).toEqual({ start: "2026-02-23", end: "2026-03-01" });
  });

  it("handles leap years", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
  });

  it("prorates a monthly budget across a week", () => {
    const result = proratedAllowance(
      [{ month: "2026-03-01", amountCents: 3100, active: true, forecast: "variable" }],
      { start: "2026-03-01", end: "2026-03-07" }
    );
    expect(result.prorated).toBe(true);
    expect(result.cents).toBe(700);
  });

  it("counts fixed expense projections in the period and skips variable ones", () => {
    const result = fixedPlannedCents(
      [
        { categoryId: "rent", amountCents: 80000, type: "fixed_recurring", active: true, day: 5, onceMonth: null },
        { categoryId: "food", amountCents: 20000, type: "variable", active: true, day: 1, onceMonth: null },
        { categoryId: "rent", amountCents: 1500, type: "fixed_once", active: true, day: 12, onceMonth: "2026-04-01" },
      ],
      { start: "2026-03-01", end: "2026-03-31" }
    );
    expect(result.cents).toBe(80000);
    expect(result.byCategory.get("rent")).toBe(80000);
    expect(result.byCategory.has("food")).toBe(false);
  });

  it("keeps refunds and transfers out of net spending", () => {
    const totals = totalsFor([
      expense({ amountCents: -2000 }),
      expense({ id: "r", amountCents: 500 }),
      expense({ id: "v", kind: "transfer", amountCents: -9000 }),
      expense({ id: "i", kind: "income", amountCents: 3000 }),
    ], "EUR");
    expect(spendingCents(expense({ amountCents: 500 }))).toBe(-500);
    expect(totals.netSpend).toBe(1500);
    expect(totals.income).toBe(3000);
    expect(totals.cashFlow).toBe(1500);
  });

  it("adds up finished months and leaves the current one out of savings", () => {
    const history = [
      expense({ id: "a", date: "2026-06-10", kind: "income", amountCents: 1000 }),
      expense({ id: "b", date: "2026-06-11", amountCents: -400 }),
      expense({ id: "c", date: "2026-07-10", kind: "income", amountCents: 1000 }),
      expense({ id: "d", date: "2026-07-11", amountCents: -3000 }),
      expense({ id: "e", date: "2026-08-10", kind: "income", amountCents: 500 }),
      expense({ id: "f", date: "2026-08-02", kind: "transfer", amountCents: -9000 }),
    ];
    const result = savingsByMonth(history, "EUR", ["2026-06", "2026-07", "2026-08"], (date) => date.slice(0, 7), "2026-08");
    expect(result.rows.map((row) => row.cents)).toEqual([600, -2000, 500]);
    expect(result.totalCents).toBe(-1400);
    expect(result.from).toBe("2026-06");
    expect(result.to).toBe("2026-07");
  });
});

describe("salary period", () => {
  const salaryIds = new Set(["salary"]);
  const november = { start: "2026-11-01", end: "2026-11-30" };
  const pay = (date: string, kind: "income" | "expense" = "income") => ({
    date,
    kind,
    merchant: "KINGFISHER",
    categoryId: "salary",
  });

  it("counts a payment received from the 25th in the next month", () => {
    expect(fundedMonth("2026-10-28")).toBe("2026-11");
    expect(fundedMonth("2026-11-26")).toBe("2026-12");
    expect(fundedMonth("2026-12-26")).toBe("2027-01");
    expect(fundedMonth("2026-11-10")).toBe("2026-11");
    expect(transactionInPeriod(pay("2026-10-28"), november, "month", salaryIds)).toBe(true);
    expect(transactionInPeriod(pay("2026-11-26"), november, "month", salaryIds)).toBe(false);
    expect(transactionInPeriod(pay("2026-10-28", "expense"), november, "month", salaryIds)).toBe(false);
    expect(transactionInPeriod(pay("2026-11-26"), { start: "2026-11-23", end: "2026-11-29" }, "week", salaryIds)).toBe(false);
    expect(salaryFetchStart(november, "month")).toBe("2026-10-25");
    expect(monthPeriodBounds("2026-12")).toEqual({ start: "2026-11-25", end: "2026-12-31" });
    expect(monthPeriodBounds("2026-12", "calendar")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(expectedPayday("2026-12")).toBe("2026-12-26");
    const paydays = paydayByFundedMonth([pay("2026-11-26"), pay("2026-11-25", "expense")], salaryIds);
    expect(salaryPeriodMonth("2026-11-26", paydays)).toBe("2026-12");
    expect(salaryPeriodMonth("2026-11-25", paydays)).toBe("2026-11");
  });
});

describe("budget pace", () => {
  it("projects variable spending and stays quiet on the first day without transactions", () => {
    const pace = spendingPace({
      budgetCents: 3100,
      spentCents: 0,
      daysInPeriod: 31,
      elapsedDays: 0,
      forecast: "variable",
      coverageDate: null,
      periodEnd: "2026-03-31",
    });
    expect(pace.projectedCents).toBe(3100);
    expect(pace.expectedCents).toBe(0);
  });

  it("keeps the identified budget when the current pace is lower", () => {
    const pace = spendingPace({
      budgetCents: 3000,
      spentCents: 500,
      daysInPeriod: 30,
      elapsedDays: 10,
      forecast: "variable",
      coverageDate: "2026-03-10",
      periodEnd: "2026-03-31",
    });
    expect(pace.projectedCents).toBe(3000);
    expect(projectedSalaryLeftCents(10000, 3000, 500)).toBe(7500);
    expect(projectedSalaryLeftCents(10000, 3000, 4000)).toBe(10000);
  });

  it("projects an overshoot and limits coverage to the latest transaction", () => {
    const pace = spendingPace({
      budgetCents: 3000,
      spentCents: 2000,
      daysInPeriod: 30,
      elapsedDays: 10,
      forecast: "variable",
      coverageDate: "2026-03-10",
      periodEnd: "2026-03-31",
    });
    expect(pace.projectedCents).toBe(6000);
    expect(pace.overshootCents).toBe(3000);
    expect(pace.coverageLimited).toBe(true);
    expect(budgetStatus(2000, 3000, 10 / 30)).toBe("at_risk");
  });

  it("does not forecast a fixed budget", () => {
    const pace = spendingPace({
      budgetCents: 3000,
      spentCents: 3000,
      daysInPeriod: 30,
      elapsedDays: 30,
      forecast: "fixed",
      coverageDate: "2026-03-30",
      periodEnd: "2026-03-31",
    });
    expect(pace.estimate).toBe(false);
    expect(budgetStatus(3001, 3000, 1)).toBe("over");
    expect(budgetStatus(100, 0, 1)).toBe("over");
    expect(percentChange(100, 0)).toBeNull();
  });
});

describe("reconciliation", () => {
  const rent = {
    id: "rent",
    type: "fixed_recurring" as const,
    amountCents: 80000,
    categoryId: "housing",
    day: 5,
    active: true,
    matchMode: "merchant" as const,
    matchPattern: "LOYER",
    amountToleranceCents: 100,
    dateToleranceDays: 3,
    currency: "EUR",
    onceMonth: null,
  };

  it("confirms one unambiguous payment and leaves two candidates as suggestions", () => {
    const one = suggestLinks([rent], [
      expense({ id: "a", date: "2026-03-05", amountCents: -80000, merchant: "LOYER MARS", categoryId: "housing" }),
    ], "2026-03-01", new Set());
    expect(one).toEqual([
      { expenseId: "rent", transactionId: "a", allocatedCents: 80000, status: "confirmed" },
    ]);

    const two = suggestLinks([rent], [
      expense({ id: "a", date: "2026-03-05", amountCents: -80000, merchant: "LOYER", categoryId: "housing" }),
      expense({ id: "b", date: "2026-03-06", amountCents: -80000, merchant: "LOYER", categoryId: "housing" }),
    ], "2026-03-01", new Set());
    expect(two.every((link) => link.status === "suggested")).toBe(true);
  });

  it("supports a partial payment and refuses an allocation above the transaction", () => {
    const partial = suggestLinks([rent], [
      expense({ id: "p", date: "2026-03-05", amountCents: -40000, merchant: "LOYER", categoryId: "housing" }),
    ], "2026-03-01", new Set());
    expect(partial[0].status).toBe("suggested");
    expect(partial[0].allocatedCents).toBe(40000);
    expect(allocationFits(-40000, 30000, 20000)).toBe(false);
    expect(expenseStatus({
      type: "fixed_recurring",
      plannedCents: 80000,
      actualCents: 40000,
      expectedDate: "2026-03-05",
      today: "2026-03-20",
      matched: true,
    })).toBe("partially_paid");
  });

  it("keeps a confirmed match from being suggested again", () => {
    const again = suggestLinks([rent], [
      expense({ id: "a", date: "2026-03-05", amountCents: -80000, merchant: "LOYER", categoryId: "housing" }),
    ], "2026-03-01", new Set(["a"]));
    expect(again).toHaveLength(0);
  });

  it("sums the plan from its own debits, not every transaction of the month", () => {
    const summary = planSummary(
      [rent, { ...rent, id: "groceries", amountCents: 40000, categoryId: "groceries", matchPattern: "COURSES", variable: true }],
      [
        expense({ id: "rent-paid", date: "2026-03-05", amountCents: -80000, merchant: "LOYER MARS", categoryId: "housing" }),
        expense({ id: "lidl", date: "2026-03-08", amountCents: -2500, merchant: "LIDL", categoryId: "groceries" }),
        expense({ id: "other", date: "2026-03-09", amountCents: -9000, merchant: "AMAZON", categoryId: "shopping" }),
      ],
      { start: "2026-03-01", end: "2026-03-31" },
    );
    expect(summary.planned).toBe(120000);
    expect(summary.actual).toBe(82500);
    expect(summary.byExpense.rent).toBe(80000);
    expect(summary.byExpense.groceries).toBe(2500);
    expect(summary.fixed).toEqual({ planned: 80000, actual: 80000 });
    expect(summary.variable).toEqual({ planned: 40000, actual: 2500 });
  });
});
