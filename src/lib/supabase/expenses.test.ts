import { afterEach, describe, expect, it, vi } from "vitest";
import { restoreFixedDebits } from "./expenses";
import type { TransactionListItem } from "./transactions";

const { upsert, update, readExpenses } = vi.hoisted(() => ({ upsert: vi.fn(), update: vi.fn(), readExpenses: vi.fn() }));

vi.mock("../supabase", () => ({
  ensureSupabaseConfigured: () => {},
  supabase: {
    from: () => ({
      upsert,
      update,
      select: () => ({ eq: () => ({ order: readExpenses }) }),
    }),
  },
}));
vi.mock("./transactions", () => ({ getTransactions: vi.fn() }));

describe("restoreFixedDebits", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("writes recurring expenses on a database without imported_debit_key and makes retries idempotent", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    vi.stubGlobal("localStorage", { getItem: () => null });
    const firstId = "10000000-0000-0000-0000-000000000001";
    const rows = [
      { id: firstId, transaction_date: "2026-11-06" },
      { id: "10000000-0000-0000-0000-000000000002", transaction_date: "2026-12-07" },
    ].map((row) => ({
      ...row,
      account_number: "001",
      account_label: "Compte",
      amount_cents: -2999,
      kind: "expense",
      currency: "EUR",
      bank_category: "direct_debit",
      full_label: "ORANGE",
      category_id: "phone",
      categories: { name: "Téléphonie" },
    })) as TransactionListItem[];
    readExpenses.mockResolvedValueOnce({ data: [], error: null }).mockResolvedValueOnce({
      data: [{ id: firstId, label: "Orange", currency: "EUR", expense_type: "fixed_recurring", category_id: null }],
      error: null,
    }).mockResolvedValueOnce({
      data: [{ id: firstId, label: "Orange", currency: "EUR", expense_type: "fixed_recurring", category_id: "custom" }],
      error: null,
    });
    const selectUpdated = vi.fn().mockResolvedValue({ data: [{ id: firstId }], error: null });
    const whereIds = vi.fn(() => ({ select: selectUpdated }));
    const whereUncategorized = vi.fn(() => ({ in: whereIds }));
    const whereUser = vi.fn(() => ({ is: whereUncategorized }));
    update.mockReturnValue({ eq: whereUser });
    upsert.mockReturnValueOnce({
      select: async () => ({ data: null, error: { code: "PGRST204", message: "Could not find imported_debit_key" } }),
    }).mockReturnValueOnce({
      select: async () => ({ data: [{ id: firstId }], error: null }),
    });

    expect(await restoreFixedDebits("user-id", rows)).toBe(1);
    expect(upsert).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: firstId, label: "Orange", amount: 29.99, expense_type: "fixed_recurring", category_id: "phone" }),
    ], { onConflict: "id", ignoreDuplicates: true });
    expect(upsert.mock.calls[1][0][0]).not.toHaveProperty("imported_debit_key");

    expect(await restoreFixedDebits("user-id", rows)).toBe(1);
    expect(update).toHaveBeenCalledWith({ category_id: "phone" });
    expect(whereUser).toHaveBeenCalledWith("user_id", "user-id");
    expect(whereUncategorized).toHaveBeenCalledWith("category_id", null);
    expect(whereIds).toHaveBeenCalledWith("id", [firstId]);
    expect(await restoreFixedDebits("user-id", rows)).toBe(0);
    expect(update).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(2);
  });

  it("deactivates an imported duplicate while leaving a separate loan from the same creditor", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
    vi.stubGlobal("localStorage", { getItem: () => null });
    const rows = [
      { id: "payment-1", transaction_date: "2026-11-06", amount_cents: -12000, full_label: "PRLV SEPA FRANFINANCE RUM: ABC-120" },
      { id: "payment-2", transaction_date: "2026-12-07", amount_cents: -12000, full_label: "PRLV SEPA SOGEFINANC RUM: ABC-120" },
      { id: "payment-3", transaction_date: "2026-10-30", amount_cents: -28895, full_label: "PRLV SEPA FRANFINANCE" },
      { id: "payment-4", transaction_date: "2026-11-30", amount_cents: -28895, full_label: "PRLV SEPA FRANFINANCE" },
    ].map((row) => ({ ...row, account_number: "001", kind: "expense", currency: "EUR", categories: null })) as TransactionListItem[];
    const existing = { currency: "EUR", expense_type: "fixed_recurring", active: true };
    readExpenses.mockResolvedValue({
      data: [
        { ...existing, id: "manual", label: "Franfinance", amount: 120, expense_date: "2026-12-05" },
        { ...existing, id: "automatic", imported_debit_key: "SOGEFINANC", label: "Sogefinanc", amount: 120, expense_date: "2026-12-07" },
        { ...existing, id: "other", label: "Franfinance", amount: 288.95, expense_date: "2026-12-31" },
      ],
      error: null,
    });
    const whereIds = vi.fn(() => ({ select: async () => ({ data: [{ id: "automatic" }], error: null }) }));
    const whereActive = vi.fn(() => ({ in: whereIds }));
    update.mockReturnValue({ eq: () => ({ eq: whereActive }) });

    expect(await restoreFixedDebits("user-id", rows)).toBe(1);
    expect(update).toHaveBeenCalledWith({ active: false });
    expect(whereIds).toHaveBeenCalledWith("id", ["automatic"]);
    expect(upsert).not.toHaveBeenCalled();
  });
});
