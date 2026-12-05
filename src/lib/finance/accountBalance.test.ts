import { describe, expect, it } from "vitest";
import { accountBalance, expectedChangeCents } from "./accountBalance";

describe("account balance", () => {
  it("matches the December reference", () => {
    const balance = accountBalance({
      openingCents: -70000,
      incomeCents: 275854,
      spentCents: 125443,
      upcomingCents: 109834,
    });
    expect(balance.currentCents).toBe(80411);
    expect(balance.forecastCents).toBe(-29423);
  });

  it("keeps the forecast still when a planned charge is posted for the same amount", () => {
    const before = accountBalance({
      openingCents: -70000,
      incomeCents: 275854,
      spentCents: 125443,
      upcomingCents: 109834,
    });
    const after = accountBalance({
      openingCents: -70000,
      incomeCents: 275854,
      spentCents: 125443 + 10000,
      upcomingCents: 109834 - 10000,
    });
    expect(after.currentCents).toBe(70411);
    expect(after.upcomingCents).toBe(99834);
    expect(after.forecastCents).toBe(before.forecastCents);
  });

  it("deducts a negative income once and does not add a salary already stored in the opening", () => {
    const deducted = accountBalance({
      openingCents: -70000,
      incomeCents: 275854 - 5000,
      spentCents: 125443,
      upcomingCents: 0,
    });
    expect(deducted.currentCents).toBe(80411 - 5000);
    const salaryAlreadyInsideOpening = accountBalance({
      openingCents: -70000 + 275854,
      incomeCents: 0,
      spentCents: 125443,
      upcomingCents: 0,
    });
    expect(salaryAlreadyInsideOpening.currentCents).toBe(80411);
  });

  it("computes the expected change as forecast minus current balance", () => {
    expect(expectedChangeCents(55115, -109808)).toBe(-164923);
    expect(expectedChangeCents(10000, 10000)).toBe(0);
    expect(expectedChangeCents(-2000, 3000)).toBe(5000);
    const balance = accountBalance({
      openingCents: -70000,
      incomeCents: 275854,
      spentCents: 150739,
      upcomingCents: 95884,
    });
    const forecastCents = balance.forecastCents - 90151;
    expect(expectedChangeCents(balance.currentCents, forecastCents)).toBe(forecastCents - balance.currentCents);
  });
});
