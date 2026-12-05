import { describe, expect, it } from "vitest";
import { categoryDonut } from "./categoryDonut";

describe("category donut", () => {
  it("keeps three categories and folds the rest into others", () => {
    const donut = categoryDonut([
      { id: "restaurants", amountCents: 33790 },
      { id: "credit", amountCents: 28895 },
      { id: "lodging", amountCents: 17014 },
      { id: "fuel", amountCents: 16000 },
      { id: "groceries", amountCents: 15000 },
      { id: "rest", amountCents: 14744 },
    ]);
    expect(donut.totalCents).toBe(125443);
    expect(donut.slices.map((slice) => slice.id)).toEqual(["restaurants", "credit", "lodging", "others"]);
    expect(donut.slices.reduce((sum, slice) => sum + slice.amountCents, 0)).toBe(donut.totalCents);
    expect(donut.otherIds).toEqual(["fuel", "groceries", "rest"]);
    expect(Math.round(donut.slices[0].share * 100)).toBe(27);
  });

  it("hides others when three categories or fewer remain", () => {
    const donut = categoryDonut([
      { id: "a", amountCents: 100 },
      { id: "b", amountCents: 50 },
      { id: "c", amountCents: 0 },
    ]);
    expect(donut.slices.map((slice) => slice.id)).toEqual(["a", "b"]);
  });
});
