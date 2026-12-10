import { supabase, ensureSupabaseConfigured } from "../supabase";
import { Database } from "@/types/database";
import { isGuestSession, isGuestUser } from "@/lib/guest/session";
import { guestCreateExpense, guestDeleteExpense, guestExpenses, guestUpdateExpense } from "@/lib/guest/data";
import { dayToDateString, getDayOfMonth } from "@/lib/date";
import { accountChoiceKey, accountKey, accountName, collectAccounts, settleAccounts } from "@/lib/finance/accounts";
import { invalidateBudgetCache } from "@/lib/finance/budgetCache";
import { formatISODate, monthMatchesRecurrence } from "@/lib/finance/period";
import { billingDaysMatch, detectRecurringDebits } from "@/lib/finance/recurringDebits";
import { normalizeMerchant } from "@/lib/transactions/normalize";
import { applyBankCategories, getTransactions, type TransactionListItem } from "./transactions";

type ExpenseInsert = Database["public"]["Tables"]["expenses"]["Insert"];

export async function getExpenses(userId: string) {
  if (isGuestUser(userId)) return guestExpenses();
  ensureSupabaseConfigured();
  const { data, error } = await supabase
    .from("expenses")
    .select("*, categories(*)")
    .eq("user_id", userId)
    .order("expense_date", { ascending: false });

  if (error) {
    throw new Error(`Error fetching expenses: ${error.message}`);
  }

  return data;
}

export async function createExpense(expense: ExpenseInsert) {
  if (isGuestUser(expense.user_id)) return guestCreateExpense(expense);
  ensureSupabaseConfigured();
  // Par défaut, les dépenses sont actives
  const expenseWithActive = { ...expense, active: expense.active ?? true };
  const { data, error } = await supabase
    .from("expenses")
    .insert(expenseWithActive)
    .select()
    .single();

  if (error) {
    throw new Error(`Error creating expense: ${error.message}`);
  }

  invalidateBudgetCache();
  return data;
}

export async function getFixedExpenses(userId: string) {
  const expenses = await getExpenses(userId);
  return (expenses ?? []).filter((expense) => expense.expense_type !== "variable");
}

export async function restoreFixedDebits(userId: string, importedRows?: TransactionListItem[], setupAccountId?: string) {
  if (isGuestUser(userId)) return 0;
  if (!importedRows) await applyBankCategories(userId);
  const rows = importedRows ?? await getTransactions(userId, {});
  const operations = rows.map((row) => ({
    ...row,
    accountId: accountKey(row.account_number, row.account_label),
    accountName: accountName(row.account_number, row.account_label),
    date: row.transaction_date,
  }));
  const defaultId = setupAccountId ?? settleAccounts(
    collectAccounts(operations), null, localStorage.getItem(accountChoiceKey(userId, "default")),
  ).defaultId;
  const detected = detectRecurringDebits(operations.filter((row) => row.accountId === defaultId), formatISODate(new Date()));
  if (!detected.length) return 0;
  const expenses = await getFixedExpenses(userId);
  const missing: typeof detected = [];
  const categoryUpdates = new Map<string, string[]>();
  const aliasUpdates = new Map<string, string>();
  const duplicates = new Set<string>();
  for (const debit of detected) {
    const operationIds = new Set(debit.operationIds);
    const aliasKeys = new Set(debit.aliases.map(normalizeMerchant));
    const fromSource = (expense: typeof expenses[number]) => operationIds.has(expense.id)
      || (expense.imported_debit_key?.startsWith("mandate|") && operationIds.has(expense.imported_debit_key.split("|")[1]));
    const generated = (expense: typeof expenses[number]) => Boolean(expense.imported_debit_key || fromSource(expense));
    let matches = expenses.filter((expense) => {
      if (expense.expense_type === "fixed_once" || expense.currency !== "EUR") return false;
      if (expense.imported_debit_key === debit.key || fromSource(expense)) return true;
      if (expense.imported_debit_key?.startsWith("mandate|")) return false;
      return Math.round(Number(expense.amount) * 100) === debit.amountCents
        && (expense.recurrence_months ?? 1) === debit.interval
        && billingDaysMatch(getDayOfMonth(expense.expense_date), debit.day)
        && [expense.label, ...(expense.match_pattern ?? "").split("\n")]
          .some((label) => aliasKeys.has(normalizeMerchant(label)));
    });
    const sameTerms = detected.some((other) => other !== debit
      && other.amountCents === debit.amountCents && other.interval === debit.interval && billingDaysMatch(other.day, debit.day)
      && other.aliases.some((label) => aliasKeys.has(normalizeMerchant(label))));
    if (sameTerms && matches.length) {
      // Similar legacy entries without a source cannot be assigned to either mandate safely.
      matches = matches.filter((expense) => expense.imported_debit_key === debit.key || fromSource(expense));
      if (!matches.length) continue;
    }
    matches.sort((left, right) => Number(left.active === false) - Number(right.active === false)
      || Number(generated(left)) - Number(generated(right))
      || Number(Boolean(right.category_id)) - Number(Boolean(left.category_id))
      || left.id.localeCompare(right.id));
    const [keeper, ...others] = matches;
    if (!keeper) {
      missing.push(debit);
      continue;
    }
    for (const expense of others) {
      if (expense.active !== false && generated(expense)
        && Math.round(Number(expense.amount) * 100) === debit.amountCents
        && (expense.recurrence_months ?? 1) === debit.interval
        && billingDaysMatch(getDayOfMonth(expense.expense_date), debit.day)) duplicates.add(expense.id);
    }
    if (debit.categoryId && generated(keeper) && !keeper.category_id) {
      const ids = categoryUpdates.get(debit.categoryId) ?? [];
      ids.push(keeper.id);
      categoryUpdates.set(debit.categoryId, ids);
    }
    if (debit.aliases.length > 1 && (generated(keeper) || keeper.match_mode === "merchant")) {
      const current = (keeper.match_pattern ?? "").split("\n").filter(Boolean);
      const keys = new Set(current.map(normalizeMerchant));
      const additional = debit.aliases.filter((label) => !keys.has(normalizeMerchant(label)));
      if (additional.length) aliasUpdates.set(keeper.id, [...current, ...additional].join("\n"));
    }
  }
  let updated = 0;
  for (const [id, matchPattern] of aliasUpdates) {
    const { error } = await supabase.from("expenses").update({ match_pattern: matchPattern })
      .eq("user_id", userId)
      .eq("id", id);
    if (error) throw new Error("Could not save aliases for a recurring payment", { cause: error });
    invalidateBudgetCache();
    updated += 1;
  }
  for (const [categoryId, ids] of categoryUpdates) {
    const { data, error } = await supabase.from("expenses").update({ category_id: categoryId })
      .eq("user_id", userId)
      .is("category_id", null)
      .in("id", ids)
      .select("id");
    if (error) throw new Error("Could not categorize detected recurring payments", { cause: error });
    if (data?.length) {
      updated += data.length;
      invalidateBudgetCache();
    }
  }
  if (duplicates.size) {
    const { data, error } = await supabase.from("expenses").update({ active: false })
      .eq("user_id", userId)
      .eq("active", true)
      .in("id", [...duplicates])
      .select("id");
    if (error) throw new Error("Could not deactivate duplicated recurring payments", { cause: error });
    updated += data?.length ?? 0;
    invalidateBudgetCache();
  }
  if (!missing.length) return updated;
  const definition = (debit: typeof missing[number]): ExpenseInsert => ({
    user_id: userId,
    label: debit.label.slice(0, 255),
    amount: debit.amountCents / 100,
    category_id: debit.categoryId,
    currency: "EUR",
    expense_date: dayToDateString(debit.day),
    expense_type: "fixed_recurring",
    match_mode: "merchant",
    match_pattern: debit.aliases.join("\n"),
    active: true,
    ...(debit.interval > 1 ? { recurrence_months: debit.interval, recurrence_anchor_month: debit.anchorMonth } : {}),
  });
  const save = async (debits: typeof missing) => {
    if (!debits.length) return 0;
    const definitions = debits.map((debit) => ({ ...definition(debit), imported_debit_key: debit.key }));
    let { data, error } = await supabase.from("expenses").upsert(definitions, {
      onConflict: "user_id,imported_debit_key",
      ignoreDuplicates: true,
    }).select("id");
    if (error && /imported_debit_key/i.test(error.message) && ["PGRST204", "42703"].includes(error.code)) {
      // Older databases can still deduplicate retries with the source operation's UUID.
      const compatibleRows = debits.map((debit) => ({ ...definition(debit), id: debit.sourceId }));
      ({ data, error } = await supabase.from("expenses").upsert(compatibleRows, {
        onConflict: "id",
        ignoreDuplicates: true,
      }).select("id"));
    }
    if (error) throw new Error("Could not restore detected recurring payments", { cause: error });
    invalidateBudgetCache();
    return data?.length ?? 0;
  };
  const monthly = await save(missing.filter((debit) => debit.interval === 1));
  return updated + monthly + await save(missing.filter((debit) => debit.interval > 1));
}

export async function updateExpense(
  expenseId: string,
  updates: Database["public"]["Tables"]["expenses"]["Update"]
) {
  if (isGuestSession()) return guestUpdateExpense(expenseId, updates);
  ensureSupabaseConfigured();
  const { data, error } = await supabase
    .from("expenses")
    .update(updates)
    .eq("id", expenseId)
    .select()
    .single();

  if (error) {
    throw new Error(`Error updating expense: ${error.message}`);
  }

  return data;
}

export async function deleteExpense(expenseId: string) {
  if (isGuestSession()) {
    guestDeleteExpense(expenseId);
    return;
  }
  ensureSupabaseConfigured();
  const { error } = await supabase
    .from("expenses")
    .delete()
    .eq("id", expenseId);

  if (error) {
    throw new Error(`Error deleting expense: ${error.message}`);
  }
}

export async function getExpensesByCategory(userId: string) {
  const data = await getFixedExpenses(userId);

  // Type for category totals
  type CategoryTotal = { name: string; total: number; color: string };

  // Filtrer les dépenses actives (active !== false pour gérer les anciennes dépenses sans ce champ)
  const month = formatISODate(new Date()).slice(0, 7);
  const activeExpenses = data.filter((expense) => expense.active !== false
    && (expense.expense_type !== "fixed_recurring" || monthMatchesRecurrence(month, expense.recurrence_months, expense.recurrence_anchor_month)));

  // Group by category and calculate totals
  const grouped = activeExpenses.reduce((acc, expense) => {
    const category = expense.categories as { name: string; color: string } | null;
    const categoryName = category?.name || "Other";
    const categoryColor = category?.color || "#A1A1A1";
    
    if (!acc[categoryName]) {
      acc[categoryName] = {
        name: categoryName,
        total: 0,
        color: categoryColor,
      };
    }
    acc[categoryName].total += Number(expense.amount);
    return acc;
  }, {} as Record<string, CategoryTotal>);

  // Calculate total expenses
  const categoryValues: CategoryTotal[] = Object.values(grouped);
  const totalExpenses = categoryValues.reduce(
    (sum, cat) => sum + cat.total,
    0
  );

  // Convert to array and calculate percentages
  return categoryValues.map((cat) => ({
    ...cat,
    percent: totalExpenses > 0 ? (cat.total / totalExpenses) * 100 : 0,
  }));
}

