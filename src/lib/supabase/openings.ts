import { supabase, ensureSupabaseConfigured } from "../supabase";
import { isGuestUser } from "@/lib/guest/session";
import { guestDeleteOpening, guestOpenings, guestSaveOpening } from "@/lib/guest/data";
import type { MonthOpening } from "@/lib/finance/openingBalance";

function missingTable(message: string) {
  return /month_opening_balances|schema cache/i.test(message);
}

export async function getMonthOpenings(userId: string): Promise<MonthOpening[]> {
  if (isGuestUser(userId)) return guestOpenings();
  ensureSupabaseConfigured();
  const { data, error } = await supabase
    .from("month_opening_balances")
    .select("*")
    .eq("user_id", userId);
  if (error) {
    if (missingTable(error.message)) return [];
    throw new Error(`Error fetching opening balances: ${error.message}`);
  }
  return (data ?? []).map((row) => ({
    month: String(row.month).slice(0, 7),
    amountCents: Number(row.amount_cents),
    accountKey: row.account_key || "",
    bankBalanceCents: row.bank_balance_cents == null ? null : Number(row.bank_balance_cents),
  }));
}

export async function saveMonthOpening(userId: string, month: string, amountCents: number, accountKey = "", bankBalanceCents?: number) {
  if (isGuestUser(userId)) {
    guestSaveOpening(month, amountCents);
    return;
  }
  ensureSupabaseConfigured();
  const row = { user_id: userId, month: `${month}-01`, amount_cents: amountCents };
  const write = (scoped: boolean, storeBankBalance: boolean) => supabase.from("month_opening_balances").upsert({
    ...row,
    ...(scoped ? { account_key: accountKey } : {}),
    ...(storeBankBalance && bankBalanceCents != null ? { bank_balance_cents: bankBalanceCents } : {}),
  }, { onConflict: scoped ? "user_id,month,account_key" : "user_id,month" });
  let scoped = true;
  let { error } = await write(scoped, true);
  if (!accountKey && error && /account_key/i.test(error.message)) {
    scoped = false;
    ({ error } = await write(scoped, true));
  }
  if (error && /bank_balance_cents/i.test(error.message)) {
    ({ error } = await write(scoped, false));
  }
  if (scoped && !accountKey && error && /account_key/i.test(error.message)) {
    ({ error } = await write(false, false));
  }
  if (error) {
    if (/account_key/i.test(error.message)) {
      throw new Error("Run supabase/migrations/account_month_openings.sql to save a balance for this account.");
    }
    if (missingTable(error.message)) {
      throw new Error("Run supabase/migrations/add_month_opening_balances.sql to save a starting balance.");
    }
    throw new Error(`Error saving opening balance: ${error.message}`);
  }
}

export async function deleteMonthOpening(userId: string, month: string, accountKeys = [""]) {
  if (isGuestUser(userId)) {
    guestDeleteOpening(month);
    return;
  }
  ensureSupabaseConfigured();
  const removal = () => supabase
    .from("month_opening_balances")
    .delete()
    .eq("user_id", userId)
    .eq("month", `${month}-01`);
  // Quote the legacy empty key explicitly in the PostgREST list filter.
  const keys = [...new Set(accountKeys)];
  const scopedRemoval = keys.length === 1
    ? removal().eq("account_key", keys[0])
    : removal().filter("account_key", "in", `(${keys.map((key) => JSON.stringify(key)).join(",")})`);
  let { error } = await scopedRemoval;
  if (accountKeys.includes("") && error && /account_key/i.test(error.message)) {
    ({ error } = await removal());
  }
  if (error) {
    if (missingTable(error.message)) {
      throw new Error("Run supabase/migrations/add_month_opening_balances.sql to save a starting balance.");
    }
    throw new Error(`Error clearing opening balance: ${error.message}`);
  }
}
