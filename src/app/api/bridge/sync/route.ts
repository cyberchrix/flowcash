import { NextResponse } from "next/server";
import { bridgeAccessToken, bridgeList } from "@/lib/bridge/client";
import { BridgeAccount, BridgeTransaction, bridgeToRows } from "@/lib/bridge/map";
import { createCookieClient } from "@/lib/supabase/server";
import { importBankRows } from "@/lib/supabase/importBankRows";

export async function POST() {
  try {
    const supabase = await createCookieClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

    const token = await bridgeAccessToken(user.id);
    const [accounts, transactions] = await Promise.all([
      bridgeList<BridgeAccount>(token, "/v3/aggregation/accounts?limit=500"),
      bridgeList<BridgeTransaction>(token, "/v3/aggregation/transactions?limit=500"),
    ]);
    const raw = bridgeToRows(transactions, accounts);
    if (raw.length === 0) {
      return NextResponse.json({ imported: 0, fetched: transactions.length, accounts: accounts.length });
    }

    const saved = await importBankRows(supabase, user.id, "Bridge", raw);
    return NextResponse.json({ imported: saved, fetched: transactions.length, accounts: accounts.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Synchronisation impossible";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
