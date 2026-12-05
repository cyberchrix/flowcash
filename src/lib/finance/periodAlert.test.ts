import { describe, expect, it } from "vitest";
import { periodAlert } from "./periodAlert";

const period = { periodStart: "2026-11-26", periodEnd: "2026-12-24", today: "2026-12-05" };

describe("period alert", () => {
  it("names the charge that takes the balance below zero", () => {
    const alert = periodAlert({
      ...period,
      currentCents: 20000,
      spentCents: 10000,
      upcoming: [
        { due: "2026-12-10", amountCents: 8000 },
        { due: "2026-12-18", amountCents: 15000 },
      ],
    });
    expect(alert).toEqual({ kind: "charges", date: "2026-12-18", forecastCents: -3000 });
  });

  it("extends the posted daily spending when the charges still leave money", () => {
    const alert = periodAlert({
      ...period,
      currentCents: 30000,
      spentCents: 20000,
      upcoming: [{ due: "2026-12-20", amountCents: 5000 }],
    });
    expect(alert?.kind).toBe("pace");
    expect(alert && alert.date < period.periodEnd).toBe(true);
    expect(alert?.forecastCents).toBe(25000);
  });

  it("stays quiet when the pace holds through the period end", () => {
    const alert = periodAlert({
      ...period,
      currentCents: 200000,
      spentCents: 10000,
      upcoming: [],
    });
    expect(alert).toEqual({ kind: "safe", date: "2026-12-24", forecastCents: 200000 });
  });

  it("says the balance is already below zero", () => {
    expect(periodAlert({ ...period, currentCents: -100, spentCents: 0, upcoming: [] })?.kind).toBe("already");
  });

  it("does not guess a pace outside the current period", () => {
    expect(periodAlert({ ...period, today: "2026-12-26", currentCents: -100, spentCents: 5000, upcoming: [] })).toBeNull();
  });
});
