import { describe, expect, it } from "vitest";
import { assistantMonthArguments, resolveAssistantMonth } from "./assistantPeriod";

describe("assistant month follow-ups", () => {
  it("uses the most recent November when the user gave no year", () => {
    const month = resolveAssistantMonth("Et en novembre ?", "Combien ai-je dépensé en courses ?", "2026-12-06");
    expect(month).toBe("2026-11");
    expect(assistantMonthArguments("spending_total", {
      query: "courses", from: "2023-11-01", to: "2023-11-30",
    }, month)).toEqual({ query: "courses", from: "2026-11", to: "2026-11" });
  });

  it("keeps an explicit year from the question or its antecedent", () => {
    expect(resolveAssistantMonth("Et en novembre 2023 ?", "", "2026-12-06")).toBe("2023-11");
    expect(resolveAssistantMonth("And in November?", "How much did I spend in October 2025?", "2026-12-06")).toBe("2025-11");
  });

  it("uses the funded month for a spending follow-up in salary mode", () => {
    expect(assistantMonthArguments("spending_total", {
      query: "fuel", from: "2026-11-01", to: "2026-11-30",
    }, "2026-11", true)).toEqual({ query: "fuel", period: "2026-11" });
  });

  it("handles year boundaries and leaves comparisons open for clarification", () => {
    expect(resolveAssistantMonth("Et en août ?", "", "2026-02-01")).toBe("2025-08");
    expect(resolveAssistantMonth("Et en novembre ?", "Compare 2024 et 2025", "2026-12-06")).toBeNull();
    expect(resolveAssistantMonth("De mai à novembre ?", "", "2026-12-06")).toBeNull();
  });
});
