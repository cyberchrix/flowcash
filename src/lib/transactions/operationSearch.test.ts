import { describe, expect, it } from "vitest";
import { operationMatchesSearch, searchAmountCents, searchCategoryIds, searchDateShortcut } from "./operationSearch";

describe("operation search", () => {
  it("includes descendants of the selected category without including siblings", () => {
    const categories = [
      { id: "car", parentId: null },
      { id: "insurance", parentId: "car" },
      { id: "auto-insurance", parentId: "insurance" },
      { id: "shopping", parentId: null },
    ];
    expect(searchCategoryIds("car", categories)).toEqual(new Set(["car", "insurance", "auto-insurance"]));
    expect(searchCategoryIds("", categories).size).toBe(0);
  });

  it("uses whole calendar months across year boundaries", () => {
    expect(searchDateShortcut("2027-01-03", 3)).toEqual({ start: "2026-11-01", end: "2027-01-31" });
    expect(searchDateShortcut("2024-03-20", 1, true)).toEqual({ start: "2024-02-01", end: "2024-02-29" });
  });

  it("parses decimal amounts without rounding and accepts zero", () => {
    expect(searchAmountCents("11,30")).toBe(1130);
    expect(searchAmountCents("0")).toBe(0);
    expect(searchAmountCents("11.301")).toBeNull();
    expect(searchAmountCents("-11")).toBeNull();
  });

  it("combines text, inclusive dates, category, account, direction and absolute amount", () => {
    const row = { text: "ccn mouscon", date: "2026-12-04", accountId: "current", categoryId: "tobacco", amountCents: -1130 };
    const filters = {
      query: "ccn", start: "2026-12-04", end: "2026-12-04", accountId: "current",
      categories: new Set(["tobacco"]), direction: "expense" as const, min: 1130, max: 1130,
    };
    expect(operationMatchesSearch(row, filters)).toBe(true);
    expect(operationMatchesSearch(row, { ...filters, direction: "income" })).toBe(false);
    expect(operationMatchesSearch(row, { ...filters, accountId: "" })).toBe(true);
    expect(operationMatchesSearch(row, { ...filters, categories: new Set(["fuel"]) })).toBe(false);
  });
});
