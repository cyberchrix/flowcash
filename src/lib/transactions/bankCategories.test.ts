import { describe, expect, it } from "vitest";
import { bankCategoryPath, bankParentIds, expenseCategoryChoices, incomeCategoryIds, usableBankCategory } from "./bankCategories";

describe("usableBankCategory", () => {
  it("keeps a bank category and skips the unlabeled bucket", () => {
    expect(usableBankCategory("Vie quotidienne")).toBe("Vie quotidienne");
    expect(usableBankCategory("Non catégorisée")).toBeNull();
    expect(usableBankCategory("  ")).toBeNull();
    expect(usableBankCategory("card")).toBeNull();
    expect(usableBankCategory("transfer")).toBeNull();
  });
});

describe("bankCategoryPath", () => {
  it("preserves the hierarchy supplied by the bank", () => {
    expect(bankCategoryPath("Vie quotidienne", "Alimentation")).toEqual({ parent: "Vie quotidienne", child: "Alimentation" });
    expect(bankCategoryPath("Loisirs", "LOISIRS")).toEqual({ parent: "Loisirs", child: null });
  });

  it("uses a real subcategory without creating groups from operation types or placeholders", () => {
    expect(bankCategoryPath("card", "Alimentation")).toEqual({ parent: "Alimentation", child: null });
    expect(bankCategoryPath("deferred_debit_card", "unknown")).toBeNull();
    expect(bankCategoryPath(null, null)).toBeNull();
  });
});

describe("incomeCategoryIds", () => {
  it("includes the salary category and its subcategories", () => {
    const ids = incomeCategoryIds([
      { id: "work", name: "Revenus du travail", parentId: null },
      { id: "salary", name: "Salaire fixe", parentId: "work" },
      { id: "food", name: "Vie quotidienne", parentId: null },
    ]);
    expect(ids.has("work")).toBe(true);
    expect(ids.has("salary")).toBe(true);
    expect(ids.has("food")).toBe(false);
  });
});

describe("expenseCategoryChoices", () => {
  it("uses the requested language for both levels of a category", () => {
    const categories = [
      { id: "car", name: "Auto et Moto", parentId: null, color: "#0EA5E9" },
      { id: "insurance", name: "Car insurance", nameFr: "Assurance auto", parentId: "car", color: "#0EA5E9" },
    ];
    expect(expenseCategoryChoices(categories, "fr").map(({ label }) => label)).toEqual(["Auto et Moto · Assurance auto"]);
    expect(expenseCategoryChoices(categories, "en").map(({ label }) => label)).toEqual(["Car · Car insurance"]);
  });

  it("offers subcategories once the bank hierarchy exists", () => {
    const choices = expenseCategoryChoices([
      { id: "daily", name: "Vie quotidienne", parentId: null, color: "#111" },
      { id: "food", name: "Alimentation", parentId: "daily", color: "#111" },
      { id: "groceries", name: "Groceries", parentId: null, color: "#222" },
      { id: "transfers", name: "Virements reçus", parentId: null, color: "#333" },
    ]);
    expect(choices.map((choice) => choice.label)).toEqual(["Everyday life · Groceries", "Incoming transfers"]);
  });
});

describe("bankParentIds", () => {
  it("keeps parents that have a subcategory or a direct transaction", () => {
    const ids = bankParentIds(
      [
        { id: "daily", parentId: null },
        { id: "food", parentId: "daily" },
        { id: "transfers", parentId: null },
        { id: "groceries", parentId: null },
      ],
      ["transfers"]
    );
    expect([...ids].sort()).toEqual(["daily", "transfers"]);
  });
});
