import { describe, expect, it } from "vitest";
import { categorizeTransaction, keywordRulePattern } from "./categorize";
import { DEFAULT_KEYWORDS } from "./defaultKeywords";

describe("categorizeTransaction", () => {
  it("requires every saved word regardless of their order and ignores partial words", () => {
    const pattern = keywordRulePattern(["Tabac Ccn", "ccn"]);
    expect(pattern).toBe("CCN\nTABAC");
    const rule = { pattern: pattern!, categoryName: "Tabac", needsReview: false, priority: 110 };
    expect(categorizeTransaction("TABAC ACHAT LUINGNE CCN", -1000, [rule]).categoryName).toBe("Tabac");
    expect(categorizeTransaction("CCN MOUSCON LUINGNE", -1000, [rule]).categoryName).toBeNull();
    expect(categorizeTransaction("CCN TABACALERA", -1000, [rule]).categoryName).toBeNull();
    expect(keywordRulePattern(["X8230"])).toBeNull();
  });

  it("preserves contiguous matching for existing multi-word rules", () => {
    const rule = { pattern: "COIN PRESSE", categoryName: "Tabac", needsReview: false, priority: 110 };
    expect(categorizeTransaction("COIN PRESSE BELGIQUE", -1000, [rule]).categoryName).toBe("Tabac");
    expect(categorizeTransaction("PRESSE AU COIN", -1000, [rule]).categoryName).toBeNull();
  });

  it("leaves a known shop uncategorized until a keyword exists", () => {
    expect(DEFAULT_KEYWORDS).not.toContainEqual(expect.objectContaining({ pattern: "LIDL", categoryName: "Groceries" }));
    const result = categorizeTransaction("LIDL CITY", -1500);
    expect(result.categoryName).toBeNull();
    expect(result.kind).toBe("expense");
    expect(result.needsReview).toBe(true);
  });

  it("uses a saved keyword for Lidl", () => {
    const result = categorizeTransaction("LIDL CITY", -1500, [{
      pattern: "LIDL",
      categoryName: "Groceries",
      amountCents: null,
      kind: null,
      needsReview: false,
      priority: 40,
    }]);
    expect(result.categoryName).toBe("Groceries");
  });

  it("uses the merchant keyword instead of the card number", () => {
    const result = categorizeTransaction("CARTE X8230 LECLERC", -1000, [
      { pattern: "X8230", categoryName: "Restaurants", amountCents: null, kind: null, needsReview: false, priority: 100 },
      { pattern: "LECLERC", categoryName: "Groceries", amountCents: null, kind: null, needsReview: false, priority: 100 },
    ]);
    expect(result.categoryName).toBe("Groceries");
    expect(categorizeTransaction("CARTE X8230 PHARMACIE", -1000, [
      { pattern: "X8230", categoryName: "Restaurants", amountCents: null, kind: null, needsReview: false, priority: 100 },
    ]).categoryName).toBeNull();
  });

  it("does not let a short keyword match inside another word", () => {
    const result = categorizeTransaction("PRELEVEMENT EUROPEEN", -1000, [
      { pattern: "EUROPE", categoryName: "Restaurants", amountCents: null, kind: null, needsReview: false, priority: 100 },
    ]);
    expect(result.categoryName).toBeNull();
  });

  it("prefers the keyword that names an amount, then the longer keyword", () => {
    const stationRules = [
      { pattern: "Q8", categoryName: "Fuel", amountCents: null, kind: null, needsReview: false, priority: 40 },
      { pattern: "Q8", categoryName: "Tobacco", amountCents: -1130, kind: null, needsReview: false, priority: 40 },
      { pattern: "INTERSTATION", categoryName: "Tobacco", amountCents: null, kind: null, needsReview: false, priority: 110 },
      { pattern: "INTERSTATION MOUSCRON", categoryName: "Fuel", amountCents: null, kind: null, needsReview: false, priority: 110 },
    ];
    expect(categorizeTransaction("Q8 MOUSCRON", -1130, stationRules).categoryName).toBe("Tobacco");
    expect(categorizeTransaction("Q8 MOUSCRON", -4000, stationRules).categoryName).toBe("Fuel");
    expect(categorizeTransaction("CARTE X8230 INTERSTATION", -1130, stationRules).categoryName).toBe("Tobacco");
    expect(categorizeTransaction("CARTE X8230 INTERSTATION MOUSCRON 22,29 EUR", -2229, stationRules).categoryName).toBe("Fuel");
  });

  it("lets a personal keyword beat a default amount rule", () => {
    const result = categorizeTransaction("Q8 MOUSCRON", -1130, [
      { pattern: "Q8", categoryName: "Tobacco", amountCents: -1130, kind: null, needsReview: false, priority: 40 },
      { pattern: "Q8", categoryName: "Fuel", amountCents: null, kind: null, needsReview: false, priority: 110 },
    ]);
    expect(result.categoryName).toBe("Fuel");
  });

  it("uses the bank subcategory when no personal keyword matches", () => {
    const rules = [
      { pattern: "ALIMENTATION", categoryName: "Groceries", amountCents: null, kind: null, needsReview: false, priority: 40 },
      { pattern: "LIDL", categoryName: "Groceries", amountCents: null, kind: null, needsReview: false, priority: 110 },
    ];
    expect(categorizeTransaction("BOULANGERIE", -450, rules, "Vie quotidienne Alimentation").categoryName).toBe("Groceries");
    expect(categorizeTransaction("LIDL", -450, rules, "Vie quotidienne Alimentation").categoryName).toBe("Groceries");
  });

  it("keeps an instant transfer out of the bank restaurant label", () => {
    const rules = [
      { pattern: "RESTAURANTS", categoryName: "Restaurants", amountCents: null, kind: null, needsReview: false, priority: 40 },
      { pattern: "VIR INSTANTANE", categoryName: "Transfers", amountCents: null, kind: "transfer" as const, needsReview: false, priority: 100 },
      { pattern: "MOTIF PENSION", categoryName: "Child support", amountCents: null, kind: null, needsReview: false, priority: 110 },
      { pattern: "MOTIF LOYER", categoryName: "Housing", amountCents: null, kind: null, needsReview: false, priority: 110 },
      { pattern: "CHIROPRACTIE", categoryName: "Health", amountCents: null, kind: null, needsReview: false, priority: 110 },
    ];
    const bank = "Loisirs Restaurants bars discotheques";
    expect(categorizeTransaction("VIR INSTANTANE EMIS MOTIF REMBOURSEMENT", -5000, rules, bank).categoryName).toBe("Transfers");
    expect(categorizeTransaction("VIR INSTANTANE EMIS MOTIF PENSION", -82500, rules, bank).categoryName).toBe("Child support");
    expect(categorizeTransaction("VIR INSTANTANE EMIS MOTIF LOYER", -40000, rules, bank).categoryName).toBe("Housing");
    expect(categorizeTransaction("VIR INSTANTANE EMIS MOTIF CHIROPRACTIE", -6000, rules, bank).categoryName).toBe("Health");
    expect(categorizeTransaction("CARTE FRITERIE THEMIS", -7490, rules, bank).categoryName).toBe("Restaurants");
  });

  it("classifies a child support transfer ahead of a generic transfer keyword", () => {
    const result = categorizeTransaction("VIR INSTANTANE EMIS MOTIF PENSION", -82500, [
      { pattern: "VIR", categoryName: "Transfers", amountCents: null, kind: "transfer", needsReview: true, priority: 40 },
      { pattern: "MOTIF PENSION", categoryName: "Child support", amountCents: null, kind: null, needsReview: false, priority: 110 },
    ]);
    expect(result.categoryName).toBe("Child support");
    expect(result.kind).toBe("expense");
  });

  it("classifies a vet visit from the bank subcategory", () => {
    const result = categorizeTransaction("CARTE CABINET VET", -4200, [
      { pattern: "CABINET VET", categoryName: "Veterinary", amountCents: null, kind: null, needsReview: false, priority: 40 },
    ], "Vie quotidienne Animaux domestiques");
    expect(result.categoryName).toBe("Veterinary");
  });

  it("classifies bank fees only when a keyword matches", () => {
    expect(categorizeTransaction("COTISATION JAZZ", -500, []).categoryName).toBeNull();
    const result = categorizeTransaction("COTIS MODULE S OPT CONV", -500, [
      { pattern: "COTIS MODULE", categoryName: "Bank fees", amountCents: null, kind: null, needsReview: false, priority: 110 },
    ]);
    expect(result.categoryName).toBe("Bank fees");
  });

  it("reads a keyword from the bank subcategory as well as the label", () => {
    const result = categorizeTransaction("PRELEVEMENT EUROPEEN DE ZEPHIR", -30700, [
      { pattern: "ASSURANCES AUTO", categoryName: "Car insurance", amountCents: null, kind: null, needsReview: false, priority: 40 },
    ], "Auto Assurances auto");
    expect(result.categoryName).toBe("Car insurance");
    expect(result.normalizedMerchant).not.toContain("ASSURANCES");
  });

  it("uses the kind stored on a keyword", () => {
    const salary = categorizeTransaction("VIREMENT KINGFISHER PAIE", 250000, [
      { pattern: "VIREMENT", categoryName: "Transfers", amountCents: null, kind: "transfer", needsReview: true, priority: 40 },
      { pattern: "KINGFISHER", categoryName: "Salary", amountCents: null, kind: "income", needsReview: false, priority: 40 },
    ]);
    expect(salary.kind).toBe("income");
    expect(salary.categoryName).toBe("Salary");

    const transfer = categorizeTransaction("VIREMENT VERS COMPTE EPARGNE", -20000, [
      { pattern: "VIREMENT", categoryName: "Transfers", amountCents: null, kind: "transfer", needsReview: true, priority: 40 },
    ]);
    expect(transfer.kind).toBe("transfer");
    expect(transfer.categoryName).toBe("Transfers");
  });

  it("treats a positive amount as income when no keyword matches", () => {
    const result = categorizeTransaction("REMBOURSEMENT AMI", 2500);
    expect(result.kind).toBe("income");
    expect(result.categoryName).toBeNull();
    expect(result.needsReview).toBe(true);
  });
});
