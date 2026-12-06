import { describe, expect, it } from "vitest";
import { historyHref } from "./assistantSource";

describe("assistant history link", () => {
  it("points at one month and the categories that were counted", () => {
    expect(historyHref({ from: "2026-12", to: "2026-12", categoryIds: ["restaurants", "tobacco"] })).toBe(
      "/transactions?month=2026-12&categories=restaurants%2Ctobacco",
    );
  });

  it("uses a from and to range when the total covers several months", () => {
    expect(historyHref({ from: "2026-06", to: "2026-12", categoryIds: ["salary"] })).toBe(
      "/transactions?from=2026-06&to=2026-12&category=salary",
    );
  });

  it("keeps the displayed filters alongside the exact operation reference", () => {
    expect(historyHref({ from: "2026-12-01", to: "2026-12-06", categoryIds: ["restaurants"] }, "ref")).toBe(
      "/transactions?month=2026-12&category=restaurants&assistant=ref",
    );
  });

  it("stays empty when the answer has no period and no category", () => {
    expect(historyHref({ from: null, to: null, categoryIds: [] })).toBeNull();
    expect(historyHref(null)).toBeNull();
  });
});
