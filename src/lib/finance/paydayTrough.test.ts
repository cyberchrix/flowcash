import { describe, expect, it } from "vitest";
import type { PlannedCharge } from "./budget";
import { chargesUntilPayday, fundedPeriodEnd, nextPaydayOn, paydayTrough, resolveNextPayday, spreadRemainder } from "./paydayTrough";
import { estimatedPeriodPayday, expectedPayday, monthStartForRule, paydaysFromSalaryDates, readPaydayRule, transactionMonth } from "./salaryPeriod";

const rent: PlannedCharge = { categoryId: "rent", amountCents: 10000, type: "fixed_recurring", active: true, day: 10, onceMonth: null, label: "Loyer" };
const credit: PlannedCharge = { categoryId: "credit", amountCents: 80000, type: "fixed_recurring", active: true, day: 20, onceMonth: null, label: "Crédit" };
const groceries: PlannedCharge = { categoryId: "food", amountCents: 30000, type: "variable", active: true, day: 12, onceMonth: null, label: "Courses" };

describe("payday trough", () => {
  it("uses a booked salary before the 25th ahead of a fixed-day estimate", () => {
    const rule = { kind: "day", value: 15 } as const;
    const dates = paydaysFromSalaryDates(["2026-11-13", "2026-12-15"], rule);
    expect(dates.get("2026-11")).toBe("2026-11-13");
    expect(transactionMonth("2026-11-12", dates, "salary", rule)).toBe("2026-10");
    expect(transactionMonth("2026-11-13", dates, "salary", rule)).toBe("2026-11");
    expect(fundedPeriodEnd(dates, "2026-11-13", "2026-11", rule)).toBe("2026-12-14");
  });

  it("estimates across year boundaries and preserves the calendar and legacy modes", () => {
    const rule = { kind: "before-end", value: 5 } as const;
    expect(estimatedPeriodPayday("2027-01", rule)).toBe("2026-12-28");
    expect(transactionMonth("2026-12-28", new Map(), "salary", rule)).toBe("2027-01");
    expect(transactionMonth("2026-12-28", new Map(), monthStartForRule("salary", { kind: "calendar" }))).toBe("2026-12");
    expect(paydaysFromSalaryDates(["2026-11-13", "2026-12-24", "2026-12-26"]).size).toBe(1);
    expect(readPaydayRule({ kind: "day", value: 32 })).toBeNull();
  });
  it("repeats the last payday until it falls after today", () => {
    expect(nextPaydayOn(["2026-11-26"], "2026-12-06")).toBe("2026-12-26");
    expect(nextPaydayOn(["2026-10-31"], "2026-12-06")).toBe("2026-12-31");
    expect(nextPaydayOn(["2026-11-26", "2026-12-24"], "2026-12-06")).toBe("2026-12-24");
    expect(nextPaydayOn([], "2026-12-06")).toBeNull();
  });

  it("falls back to five days before the month end when no salary is known", () => {
    expect(expectedPayday("2026-12")).toBe("2026-12-26");
    expect(expectedPayday("2026-11")).toBe("2026-11-25");
    expect(expectedPayday("2026-02")).toBe("2026-02-23");
    // 2026-12-26 is a Saturday → Monday the 28th.
    expect(resolveNextPayday([], "2026-12-06", "2026-12")).toBe("2026-12-28");
    expect(resolveNextPayday(["2026-11-26"], "2026-11-26", "2026-12")).toBe("2026-12-28");
    expect(resolveNextPayday(["2026-11-26", "2026-12-24"], "2026-12-06", "2026-12")).toBe("2026-12-24");
  });

  it("keeps fixed charges dated before payday and leaves variable spending out", () => {
    const charges = chargesUntilPayday([rent, credit, groceries], "2026-12-06", "2026-12-26", []);
    expect(charges.map((charge) => charge.label)).toEqual(["Loyer", "Crédit"]);
  });

  it("keeps a charge due before today when it has not been debited", () => {
    const mutual: PlannedCharge = { categoryId: "health", amountCents: 4200, type: "fixed_recurring", active: true, day: 5, onceMonth: null, label: "Mutuelle" };
    const charges = chargesUntilPayday([rent, mutual], "2026-12-06", "2026-12-26", [], "2026-11-26");
    expect(charges.map((charge) => charge.due)).toEqual(["2026-12-07", "2026-12-10"]);
    const trough = paydayTrough({ currentCents: 120000, today: "2026-12-06", payday: "2026-12-26", charges });
    expect(trough?.days.find((day) => day.date === "2026-12-06")).toEqual({ date: "2026-12-06", cents: 120000 });
    expect(trough?.days.find((day) => day.date === "2026-12-07")).toEqual({ date: "2026-12-07", cents: 115800 });
    expect(trough?.lowCents).toBe(105800);
    expect(trough?.causes.map((cause) => cause.label)).toEqual(["Mutuelle", "Loyer"]);
  });

  it("names the first day the balance reaches its lowest point", () => {
    const trough = paydayTrough({
      currentCents: 120000,
      today: "2026-12-06",
      payday: "2026-12-26",
      charges: [
        { label: "Loyer", amountCents: 10000, due: "2026-12-10" },
        { label: "Crédit", amountCents: 80000, due: "2026-12-20" },
        { label: "Téléphone", amountCents: 2000, due: "2026-12-18" },
        { label: "Assurance", amountCents: 5000, due: "2026-12-15" },
      ],
    });
    expect(trough?.lowDate).toBe("2026-12-20");
    expect(trough?.lowCents).toBe(23000);
    expect(trough?.days[0]).toEqual({ date: "2026-12-06", cents: 120000 });
    expect(trough?.days.at(-1)?.date).toBe("2026-12-25");
    expect(trough?.causes.map((cause) => cause.label)).toEqual(["Loyer", "Assurance", "Crédit"]);
  });

  it("stays on today when nothing is due before payday", () => {
    const trough = paydayTrough({ currentCents: 55115, today: "2026-12-06", payday: "2026-12-26", charges: [] });
    expect(trough?.lowDate).toBe("2026-12-06");
    expect(trough?.lowCents).toBe(55115);
    expect(trough?.causes).toEqual([]);
  });

  it("takes an unpaid past-due charge on today so the path matches the reserved forecast", () => {
    const trough = paydayTrough({
      currentCents: 55115,
      today: "2026-12-06",
      payday: "2026-12-28",
      charges: [
        { label: "Retard", amountCents: 11199, due: "2026-12-03" },
        { label: "Loyer", amountCents: 100000, due: "2026-12-10" },
      ],
    });
    expect(trough?.days[0]).toEqual({ date: "2026-12-06", cents: 43916 });
    expect(trough?.days.at(-1)?.cents).toBe(55115 - 11199 - 100000);
    expect(trough?.days.at(-1)?.cents).toBe(-56084);
  });

  it("spreads a remainder across the remaining days and keeps the full amount on the last day", () => {
    const days = [
      { cents: 1000 },
      { cents: 1000 },
      { cents: 800 },
      { cents: 800 },
    ];
    spreadRemainder(days, 100);
    expect(days.map((day) => day.cents)).toEqual([975, 950, 725, 700]);
    expect(days[0].cents - days.at(-1)!.cents).toBe(275);
  });

  it("returns nothing once payday has arrived", () => {
    expect(paydayTrough({ currentCents: 100, today: "2026-12-26", payday: "2026-12-26", charges: [] })).toBeNull();
  });
});
