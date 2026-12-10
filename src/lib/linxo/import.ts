import type { createCookieClient } from "@/lib/supabase/server";
import { importBankRows } from "@/lib/supabase/importBankRows";
import { linxoBankData } from "./client";
import { linxoToRows } from "./map";

export async function importLinxoSandbox(
  supabase: Awaited<ReturnType<typeof createCookieClient>>,
  userId: string,
  token: string,
  linxoUserId: string,
) {
  const { accounts, transactions } = await linxoBankData(token, linxoUserId);
  const imported = await importBankRows(supabase, userId, "Linxo Sandbox", linxoToRows(transactions, accounts));
  return { imported, fetched: transactions.length, accounts: accounts.length };
}
