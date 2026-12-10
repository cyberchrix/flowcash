import { describe, expect, it, vi } from "vitest";
import { applyKeywordRules, clearTransactionHistory, updateTransactionCategory } from "./transactions";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("../supabase", () => ({ supabase: { from }, ensureSupabaseConfigured: () => {} }));

describe("clearTransactionHistory", () => {
  it.each([["with operations", ["operation"]], ["without operations", []]])(
    "clears imported data and fixed bills for the current user, %s",
    async (_description, operationIds) => {
      const rows: Record<string, string[]> = { transactions: operationIds, bank_imports: operationIds.length ? ["file"] : [] };
      const deletes: { table: string; userId: string; ids: string[] }[] = [];
      const bills = [
        { id: "recurring", userId: "current-user", type: "fixed_recurring" },
        { id: "once", userId: "current-user", type: "fixed_once" },
        { id: "legacy", userId: "current-user", type: null },
        { id: "variable", userId: "current-user", type: "variable" },
        { id: "another-user", userId: "other-user", type: "fixed_recurring" },
      ];
      from.mockImplementation((table: string) => {
        if (table !== "expenses" && !(table in rows)) throw new Error(`Unexpected table: ${table}`);
        return {
          select: () => ({
            eq: (field: string, value: string) => {
              expect([field, value]).toEqual(["user_id", "current-user"]);
              return { limit: async () => ({ data: rows[table].map((id) => ({ id })), error: null }) };
            },
          }),
          delete: () => ({
            eq: (column: string, userId: string) => {
              expect(column).toBe("user_id");
              return {
                in: async (key: string, ids: string[]) => {
                  expect(key).toBe("id");
                  deletes.push({ table, userId, ids });
                  rows[table] = [];
                  return { error: null, count: ids.length };
                },
                or: async (filter: string) => {
                  expect(table).toBe("expenses");
                  expect(filter).toBe("expense_type.is.null,expense_type.in.(fixed_recurring,fixed_once)");
                  const ids = bills.filter((bill) => bill.userId === userId && bill.type !== "variable").map(({ id }) => id);
                  deletes.push({ table, userId, ids });
                  return { error: null, count: ids.length };
                },
              };
            },
          }),
        };
      });

      expect(await clearTransactionHistory("current-user")).toEqual({ transactions: operationIds.length, scheduledBills: 3 });
      expect(deletes).toEqual([
        ...(operationIds.length ? [
          { table: "transactions", userId: "current-user", ids: ["operation"] },
          { table: "bank_imports", userId: "current-user", ids: ["file"] },
        ] : []),
        { table: "expenses", userId: "current-user", ids: ["recurring", "once", "legacy"] },
      ]);
    },
  );
});

describe("updateTransactionCategory", () => {
  it.each([{ words: [] }, { words: ["fumeur", "CCN"] }])("updates only the selected operation with optional words ($words)", async ({ words }) => {
    const update = vi.fn(() => ({
      eq: (field: string, value: string) => {
        expect([field, value]).toEqual(["id", "operation"]);
        return { eq: () => ({ select: () => ({ single: async () => ({ data: { kind: "expense" }, error: null }) }) }) };
      },
    }));
    const upsert = vi.fn().mockResolvedValue({ error: null });
    from.mockImplementation((table: string) => {
      if (table === "categories") return {
        select: () => ({ eq: () => ({ single: async () => ({ data: { id: "tabac", user_id: "current-user" } }) }) }),
      };
      if (table === "transactions") return { update };
      if (table === "categorization_rules") return {
        upsert,
        select: () => ({ eq: async () => ({ data: [], error: null }) }),
      };
      throw new Error(`Unexpected table: ${table}`);
    });

    await updateTransactionCategory("current-user", "operation", "tabac", words);
    expect(update).toHaveBeenCalledExactlyOnceWith({ category_id: "tabac", needs_review: false });
    if (words.length) {
      expect(upsert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        user_id: "current-user", pattern: "CCN\nFUMEUR", category_id: "tabac",
      }), { onConflict: "user_id,pattern,amount_cents" });
    } else {
      expect(upsert).not.toHaveBeenCalled();
    }
  });
});

describe("applyKeywordRules", () => {
  it("reclassifies already categorized matching debits when a rule is explicitly applied", async () => {
    const pattern = "CCN\nMOUSCON";
    const budget = { category_id: "carburant", amount_cents: -1130, kind: "expense" };
    const rows = [
      { ...budget, id: "matching", full_label: "CCN LUINGNE MOUSCON" },
      { ...budget, id: "unrelated", full_label: "CCN LUINGNE" },
      { ...budget, id: "category-only", full_label: "CCN LUINGNE", bank_category: "MOUSCON" },
      { ...budget, id: "income", full_label: "CCN MOUSCON", kind: "income" },
      { ...budget, id: "specific", full_label: "CCN MOUSCON", amount_cents: -9900 },
      { ...budget, id: "already-correct", full_label: "CCN MOUSCON", category_id: "tabac" },
    ];
    const rules = [{
      pattern, category_id: "tabac", amount_cents: null, kind: null, needs_review: false, priority: 110,
      categories: { name: "Tabac" },
    }, {
      pattern, category_id: "carburant", amount_cents: -9900, kind: null, needs_review: false, priority: 110,
      categories: { name: "Carburant" },
    }];
    const query = {
      eq: vi.fn(() => query),
      in: vi.fn(() => query),
      select: vi.fn().mockResolvedValue({ data: [{ id: "matching" }], error: null }),
    };
    const update = vi.fn(() => query);
    from.mockImplementation((table: string) => {
      if (table === "categorization_rules") return {
        select: () => ({ eq: async () => ({ data: rules, error: null }) }),
      };
      if (table === "transactions") return {
        select: () => ({ eq: () => ({ range: async () => ({ data: rows, error: null }) }) }),
        update,
      };
      throw new Error(`Unexpected table: ${table}`);
    });

    expect(await applyKeywordRules("current-user")).toBe(0);
    expect(update).not.toHaveBeenCalled();
    expect(await applyKeywordRules("current-user", { pattern, categoryId: "tabac", kind: "expense" })).toBe(1);
    expect(update).toHaveBeenCalledExactlyOnceWith({ category_id: "tabac", needs_review: false });
    expect(query.in).toHaveBeenCalledExactlyOnceWith("id", ["matching"]);
    expect(query.eq.mock.calls).toEqual([["user_id", "current-user"], ["category_id", "carburant"], ["kind", "expense"]]);
  });
});
