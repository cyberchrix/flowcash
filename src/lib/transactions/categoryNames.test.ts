import { describe, expect, it } from "vitest";
import { categoryBankLabel, categoryDisplayName, categoryEnglishName, isBankOperationCode, isVariableExpenseLabel, legacyCategoryDuplicates, localizedCategoryName } from "./categoryNames";

describe("category names", () => {
  it("distinguishes payment codes from the unknown fallback and genuine categories", () => {
    expect(["card", "deferred_debit_card", "direct_debit", "transfer", "withdrawal"].every(isBankOperationCode)).toBe(true);
    expect(["unknown", "Retraits", "Cash withdrawals", "Virements émis"].some(isBankOperationCode)).toBe(false);
    expect(localizedCategoryName({ name: "unknown" }, "fr")).toBe("Inconnu");
    expect(localizedCategoryName({ name: "unknown" }, "en")).toBe("Unknown");
  });

  it("hides legacy duplicates while preserving distinct branches and unmatched categories", () => {
    const categories = [
      { id: "legacy-fees", name: "Bank fees", parentId: null },
      { id: "bank-fees", name: "Frais bancaires et de gestion (dont agios)", parentId: "finance" },
      { id: "legacy-support", name: "Child support", parentId: null },
      { id: "support", name: "Pensions", parentId: "family" },
      { id: "card", name: "card", parentId: null },
      { id: "legacy-cash", name: "Cash withdrawals", parentId: null },
      { id: "cash-a", name: "Retraits", parentId: "a" },
      { id: "cash-b", name: "Retraits", parentId: "b" },
    ];
    expect(legacyCategoryDuplicates(categories)).toEqual(new Map([
      ["legacy-fees", "bank-fees"],
      ["legacy-support", "support"],
    ]));
  });

  it("localizes legacy English names and raw bank codes for the category picker", () => {
    expect(localizedCategoryName({ name: "Bank fees" }, "fr")).toBe("Frais bancaires");
    expect(localizedCategoryName({ name: "Car insurance" }, "fr")).toBe("Assurance auto");
    expect(localizedCategoryName({ name: "Cash withdrawals" }, "fr")).toBe("Retraits d’espèces");
    expect(localizedCategoryName({ name: "Child support" }, "fr")).toBe("Pension alimentaire");
    expect(localizedCategoryName({ name: "card" }, "fr")).toBe("Paiement par carte");
    expect(localizedCategoryName({ name: "deferred_debit_card" }, "fr")).toBe("Carte à débit différé");
    expect(localizedCategoryName({ name: "direct_debit" }, "en")).toBe("Direct debit");
    expect(localizedCategoryName({ name: "Health" }, "fr")).toBe("Santé");
    expect(localizedCategoryName({ name: "Bank fees", nameFr: "Mes frais" }, "fr")).toBe("Mes frais");
    expect(localizedCategoryName({ name: "Projet Lisbonne" }, "en")).toBe("Projet Lisbonne");
  });

  it("recognizes variable spending labels without matching descriptive bill names", () => {
    expect([" Essence ", "CARBURANT", "Fuel", "Restaurants", "Tabac", "Alimentation"].every(isVariableExpenseLabel)).toBe(true);
    expect(["Loyer", "Facture carte carburant"].some(isVariableExpenseLabel)).toBe(false);
  });

  it("shows the English name for a bank category", () => {
    expect(categoryEnglishName("Vie quotidienne")).toBe("Everyday life");
    expect(categoryDisplayName({ name: "Alimentation" })).toBe("Groceries");
    expect(categoryDisplayName({ name: "Hébergement (hôtels, camping…)" })).toBe("Lodging");
  });

  it("keeps an English category and a custom app name", () => {
    expect(categoryDisplayName({ name: "Groceries" })).toBe("Groceries");
    expect(categoryDisplayName({ name: "Alimentation", nameEn: "Food" })).toBe("Food");
  });

  it("keeps the French label for the bank match", () => {
    expect(categoryBankLabel({ name: "Carburant" })).toBe("Carburant");
    expect(categoryBankLabel({ name: "Fuel", nameFr: "Carburant" })).toBe("Carburant");
    expect(categoryBankLabel({ name: "Groceries" })).toBe("");
  });
});
