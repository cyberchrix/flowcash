import { NextResponse } from "next/server";
import { bridgeAccessToken, bridgeList } from "@/lib/bridge/client";
import { BridgeAccount, BridgeTransaction, bridgeToRows, kindFromBridge } from "@/lib/bridge/map";
import { createCookieClient } from "@/lib/supabase/server";
import { categorizeTransaction } from "@/lib/transactions/categorize";
import { fingerprint, markDuplicates } from "@/lib/transactions/duplicates";
import { normalizeMerchant } from "@/lib/transactions/normalize";
import { UserCategorizationRule } from "@/lib/transactions/types";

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

    const { data: rulesData, error: rulesError } = await supabase
      .from("categorization_rules")
      .select("pattern, category_id, amount_cents, kind, needs_review, priority, categories(name)")
      .eq("user_id", user.id);
    if (rulesError) throw new Error(rulesError.message);

    const rules: UserCategorizationRule[] = (rulesData ?? []).flatMap((rule) => {
      const category = rule.categories as { name: string } | { name: string }[] | null;
      const categoryName = Array.isArray(category) ? category[0]?.name : category?.name;
      if (!categoryName) return [];
      return [{
        pattern: rule.pattern as string,
        categoryName,
        categoryId: rule.category_id as string,
        amountCents: rule.amount_cents == null ? null : Number(rule.amount_cents),
        kind: rule.kind as UserCategorizationRule["kind"],
        needsReview: Boolean(rule.needs_review),
        priority: Number(rule.priority ?? 0),
      }];
    });

    const categorized = raw.map((row) => {
      const label = row.operationLabel || row.fullLabel;
      const match = categorizeTransaction(label, row.amountCents, rules, row.fullLabel);
      const kind = row.bankCategory === "transfer" ? kindFromBridge(row) : match.kind;
      return {
        ...row,
        normalizedMerchant: match.normalizedMerchant || normalizeMerchant(label),
        kind,
        categoryName: kind === "transfer" ? null : match.categoryName,
        needsReview: kind === "transfer" ? false : match.needsReview,
        suggestedCategoryName: match.categoryName,
      };
    });

    const fingerprints = categorized.map((row) => fingerprint(row));
    const existing = new Map<string, number>();
    for (let index = 0; index < fingerprints.length; index += 80) {
      const batch = [...new Set(fingerprints.slice(index, index + 80))];
      const { data, error } = await supabase
        .from("transactions")
        .select("fingerprint")
        .eq("user_id", user.id)
        .in("fingerprint", batch);
      if (error) throw new Error(error.message);
      for (const row of data ?? []) {
        const key = row.fingerprint as string;
        existing.set(key, (existing.get(key) ?? 0) + 1);
      }
    }

    const marked = markDuplicates(categorized, existing);
    const imported = marked.filter((row) => !row.duplicate);
    const { data: bankImport, error: importError } = await supabase
      .from("bank_imports")
      .insert({
        user_id: user.id,
        filename: "Bridge",
        row_count: marked.length,
        imported_count: imported.length,
        duplicate_count: marked.length - imported.length,
      })
      .select("id")
      .single();
    if (importError || !bankImport) throw new Error(importError?.message ?? "Import impossible");

    const categoryIds = new Map(rules.map((rule) => [rule.categoryName.toLowerCase(), rule.categoryId]));
    const payload = imported.map((row) => ({
      user_id: user.id,
      import_id: bankImport.id,
      transaction_date: row.transactionDate,
      booking_date: row.bookingDate,
      account_number: row.accountNumber || null,
      account_label: row.accountLabel || null,
      operation_label: row.operationLabel || null,
      full_label: row.fullLabel,
      bank_category: row.bankCategory || null,
      bank_subcategory: null,
      amount_cents: row.amountCents,
      currency: row.currency || "EUR",
      pointed: row.pointed,
      kind: row.kind,
      normalized_merchant: row.normalizedMerchant,
      category_id: row.categoryName ? categoryIds.get(row.categoryName.toLowerCase()) ?? null : null,
      needs_review: row.needsReview,
      fingerprint: row.fingerprint,
      occurrence: row.occurrence,
    }));
    let saved = 0;
    for (let index = 0; index < payload.length; index += 80) {
      const batch = payload.slice(index, index + 80);
      const { error } = await supabase.from("transactions").insert(batch);
      if (!error) {
        saved += batch.length;
        continue;
      }
      if (error.code !== "23505") throw new Error(error.message);
      for (const row of batch) {
        const { error: rowError } = await supabase.from("transactions").insert(row);
        if (!rowError) saved += 1;
        else if (rowError.code !== "23505") throw new Error(rowError.message);
      }
    }

    if (saved !== imported.length) {
      await supabase
        .from("bank_imports")
        .update({ imported_count: saved, duplicate_count: marked.length - saved })
        .eq("id", bankImport.id);
    }

    return NextResponse.json({ imported: saved, fetched: transactions.length, accounts: accounts.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Synchronisation impossible";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
