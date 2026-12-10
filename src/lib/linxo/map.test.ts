import { describe, expect, it } from "vitest";
import { importBankRows } from "@/lib/supabase/importBankRows";
import { linxoToRows, type LinxoTransaction } from "./map";

const account = { id: "sandbox-current", name: "Compte fictif" };

const booked: LinxoTransaction = {
  id: "tx-1",
  account_id: account.id,
  status: "BOOKED",
  booking_date: "2026-12-10T00:00:00+01:00",
  transaction_date: "2026-12-09",
  amount: { amount: -42.95, currency: "EUR" },
  remittance_information: ["Exemple", "Carburant"],
};

describe("Linxo sandbox import", () => {
  it("keeps booked operations, signed cents and explicitly internal transfers", () => {
    const rows = linxoToRows([
      booked,
      booked,
      { ...booked, id: "pending", status: "PENDING" },
      { ...booked, id: "deleted", deleted: true },
      { ...booked, id: "different-account", account_id: "not-in-the-request" },
      { ...booked, id: "salary", amount: { amount: 2500, currency: "EUR" }, enrichments: { type: "DIRECT_DEPOSIT" } },
      { ...booked, id: "internal", enrichments: { type: "INTERNAL_TRANSFER" } },
    ], [account]);

    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      transactionDate: "2026-12-09",
      bookingDate: "2026-12-10",
      accountNumber: "linxo-sandbox:sandbox-current",
      fullLabel: "Exemple Carburant",
      amountCents: -4_295,
      currency: "EUR",
    });
    expect(rows[1]).toMatchObject({ amountCents: 250_000, bankCategory: "" });
    expect(rows[2].bankCategory).toBe("transfer");
  });

  it("imports two equal purchases once each and skips both on a second synchronization", async () => {
    const stored: { fingerprint: string; occurrence: number }[] = [];
    const importCounts: { imported_count: number; duplicate_count: number }[] = [];
    const supabase = {
      from(table: string) {
        switch (table) {
          case "categorization_rules":
            return { select: () => ({ eq: async () => ({ data: [], error: null }) }) };
          case "bank_imports":
            return {
              insert: () => ({ select: () => ({ single: async () => ({ data: { id: "import" }, error: null }) }) }),
              update: (counts: (typeof importCounts)[number]) => ({
                eq: () => ({ eq: async () => { importCounts.push(counts); } }),
              }),
            };
          case "transactions":
            return {
              select: () => ({ eq: () => ({ in: async () => ({ data: stored, error: null }) }) }),
              insert: async (rows: typeof stored) => {
                stored.push(...rows);
                return { error: null };
              },
            };
          default:
            throw new Error(`Unexpected table: ${table}`);
        }
      },
    } as unknown as Parameters<typeof importBankRows>[0];
    const rows = linxoToRows([booked, { ...booked, id: "tx-2" }], [account]);

    expect(await importBankRows(supabase, "test-user", "Linxo Sandbox", rows)).toBe(2);
    expect(await importBankRows(supabase, "test-user", "Linxo Sandbox", rows)).toBe(0);
    expect(stored.map(({ occurrence }) => occurrence)).toEqual([1, 2]);
    expect(importCounts).toEqual([
      { imported_count: 2, duplicate_count: 0 },
      { imported_count: 0, duplicate_count: 2 },
    ]);
  });
});
