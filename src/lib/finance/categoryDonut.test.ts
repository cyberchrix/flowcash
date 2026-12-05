import { describe, expect, it } from "vitest";
import { categoryDonut, displayPercents } from "./categoryDonut";

describe("category donut", () => {
  it("keeps three categories and folds the rest into others", () => {
    const donut = categoryDonut([
      { id: "restaurants", amountCents: 33790, count: 18 },
      { id: "credit", amountCents: 28895, count: 2 },
      { id: "lodging", amountCents: 17014, count: 4 },
      { id: "fuel", amountCents: 16000, count: 6 },
      { id: "groceries", amountCents: 15000, count: 11 },
      { id: "rest", amountCents: 14744, count: 9 },
    ]);
    expect(donut.totalCents).toBe(125443);
    expect(donut.slices.map((slice) => slice.id)).toEqual(["restaurants", "credit", "lodging", "others"]);
    expect(donut.slices.reduce((sum, slice) => sum + slice.amountCents, 0)).toBe(donut.totalCents);
    expect(donut.otherIds).toEqual(["fuel", "groceries", "rest"]);
    expect(donut.slices.find((slice) => slice.id === "others")?.count).toBe(26);
    expect(Math.round(donut.slices[0].share * 100)).toBe(27);
  });

  it("hides others when three categories or fewer remain", () => {
    const donut = categoryDonut([
      { id: "a", amountCents: 100, count: 3 },
      { id: "b", amountCents: 50, count: 1 },
      { id: "c", amountCents: 0, count: 2 },
    ]);
    expect(donut.slices.map((slice) => slice.id)).toEqual(["a", "b"]);
  });

  it("rounds category shares to 100 without changing the amounts", () => {
    expect(displayPercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(displayPercents([42845, 34330, 24624, 48940]).reduce((sum, value) => sum + value, 0)).toBe(100);
    expect(displayPercents([])).toEqual([]);
  });
});
