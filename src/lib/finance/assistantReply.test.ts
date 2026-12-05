import { describe, expect, it } from "vitest";
import { assistantBlocks, formatAssistantReply } from "./assistantReply";

describe("assistant reply", () => {
  it("keeps list lines instead of joining them", () => {
    expect(formatAssistantReply("Intro\n\n- Crédit : **428,45 €**\n- Restaurants : **343,30 €**")).toBe(
      "Intro\n\n- Crédit : **428,45 €**\n- Restaurants : **343,30 €**",
    );
  });

  it("turns a numbered sentence into a list and leaves a single amount intact", () => {
    expect(assistantBlocks("Les plus grosses catégories : 1. Crédit conso : 428,45 € 2. Restaurants : 343,30 €")).toEqual([
      { type: "paragraph", text: "Les plus grosses catégories" },
      { type: "list", ordered: true, items: ["Crédit conso : 428,45 €", "Restaurants : 343,30 €"] },
    ]);
    expect(assistantBlocks("Depuis juin 2026, vous avez dépensé 1 337,50 €.")).toEqual([
      { type: "paragraph", text: "Depuis juin 2026, vous avez dépensé 1 337,50 €." },
    ]);
  });
});
