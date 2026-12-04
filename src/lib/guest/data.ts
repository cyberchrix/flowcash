import { Database } from "@/types/database";
import { GUEST_USER_ID } from "./session";

type Category = Database["public"]["Tables"]["categories"]["Row"];
type Expense = Database["public"]["Tables"]["expenses"]["Row"];
type Transaction = Database["public"]["Tables"]["transactions"]["Row"];
type Budget = Database["public"]["Tables"]["category_budgets"]["Row"];
type Settings = Database["public"]["Tables"]["user_settings"]["Row"];
type Snapshot = Database["public"]["Tables"]["monthly_snapshots"]["Row"];

type GuestState = {
  version: number;
  categories: Category[];
  expenses: Expense[];
  transactions: Transaction[];
  budgets: Budget[];
  openings: { month: string; amountCents: number }[];
  settings: Settings;
  snapshots: Snapshot[];
};

const VERSION = 1;
const STORAGE_KEY = "availo.guest-data";
let memory: GuestState | null = null;

function iso(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftMonth(date: Date, months: number) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function dayOnOrAfter(start: Date, day: number) {
  const candidate = new Date(start.getFullYear(), start.getMonth(), day);
  if (candidate < start) candidate.setMonth(candidate.getMonth() + 1);
  return candidate;
}

export function buildGuestSeed(now: Date): Omit<GuestState, "version"> {
  const funded = shiftMonth(now, now.getDate() >= 25 ? 1 : 0);
  const payday = new Date(funded.getFullYear(), funded.getMonth() - 1, 26);
  const stamp = now.toISOString();
  const category = (id: string, name: string, nameEn: string, color: string): Category => ({
    id,
    name,
    name_en: nameEn,
    name_fr: name,
    color,
    parent_id: null,
    user_id: GUEST_USER_ID,
    created_at: stamp,
    updated_at: stamp,
  });
  const categories = [
    category("guest-salary", "Revenus du travail", "Salary", "#34D399"),
    category("guest-rent", "Loyers, Charges", "Rent", "#FB923C"),
    category("guest-insurance", "Assurances (Auto/Moto)", "Car insurance", "#0EA5E9"),
    category("guest-financing", "Financement", "Car financing", "#8A2BFF"),
    category("guest-credit", "Crédit conso", "Consumer credit", "#FF2D8A"),
    category("guest-subscriptions", "Abonnements et téléphonie", "Subscriptions", "#818CF8"),
    category("guest-groceries", "Alimentation", "Groceries", "#10B981"),
    category("guest-restaurants", "Restaurants, bars, discothèques…", "Restaurants", "#F59E0B"),
    category("guest-fuel", "Carburant", "Fuel", "#316CFF"),
    category("guest-tobacco", "Tabac", "Tobacco", "#A1A1A1"),
    category("guest-support", "Pensions", "Support payments", "#64748B"),
  ];
  const byId = new Map(categories.map((item) => [item.id, item]));

  const expense = (
    id: string,
    label: string,
    amount: number,
    categoryId: string,
    day: number,
    type: "fixed_recurring" | "variable",
    pattern: string | null,
    active = true,
  ): Expense => ({
    id,
    user_id: GUEST_USER_ID,
    label,
    amount,
    currency: "EUR",
    category_id: categoryId,
    expense_date: iso(new Date(funded.getFullYear(), funded.getMonth(), day)),
    active,
    expense_type: type,
    match_mode: pattern ? "merchant" : "none",
    match_pattern: pattern,
    amount_tolerance_cents: 0,
    date_tolerance_days: 2,
    created_at: stamp,
    updated_at: stamp,
  });
  const expenses = [
    expense("guest-rent-bill", "Loyer", 920, "guest-rent", 5, "fixed_recurring", "LOYER"),
    expense("guest-insurance-bill", "Assurance auto", 64.5, "guest-insurance", 8, "fixed_recurring", "ASSURANCE"),
    expense("guest-car-bill", "Crédit auto", 210, "guest-financing", 12, "fixed_recurring", "CREDIT AUTO"),
    expense("guest-netflix", "Netflix", 15.99, "guest-subscriptions", 15, "fixed_recurring", "NETFLIX"),
    expense("guest-power", "Électricité", 78, "guest-rent", 20, "fixed_recurring", "EDF"),
    expense("guest-credit-bill", "Crédit conso", 145, "guest-credit", 3, "fixed_recurring", "CREDIT CONSO"),
    expense("guest-pension", "Pension", 250, "guest-support", 5, "fixed_recurring", null, false),
    expense("guest-groceries-bill", "Courses", 380, "guest-groceries", 1, "variable", null),
    expense("guest-restaurants-bill", "Restaurants", 150, "guest-restaurants", 1, "variable", null),
    expense("guest-fuel-bill", "Carburant", 90, "guest-fuel", 1, "variable", null),
    expense("guest-tobacco-bill", "Tabac", 45, "guest-tobacco", 1, "variable", null),
  ];

  let transactionCount = 0;
  const transactions: Transaction[] = [];
  const addTransaction = (date: Date, label: string, merchant: string, amountCents: number, categoryId: string, kind: Transaction["kind"]) => {
    transactionCount += 1;
    transactions.push({
      id: `guest-tx-${transactionCount}`,
      user_id: GUEST_USER_ID,
      import_id: "guest-import",
      transaction_date: iso(date),
      booking_date: iso(date),
      account_number: "0001",
      account_label: "Compte courant",
      operation_label: label,
      full_label: label,
      bank_category: byId.get(categoryId)?.name ?? null,
      bank_subcategory: null,
      amount_cents: amountCents,
      currency: "EUR",
      pointed: true,
      kind,
      normalized_merchant: merchant,
      category_id: categoryId,
      needs_review: false,
      fingerprint: `guest-${transactionCount}`,
      occurrence: 1,
      created_at: stamp,
      updated_at: stamp,
    });
  };

  for (let monthsAgo = 0; monthsAgo < 4; monthsAgo += 1) {
    const paid = new Date(payday.getFullYear(), payday.getMonth() - monthsAgo, 26);
    addTransaction(paid, "KINGFISHER SALAIRE", "KINGFISHER", 245000, "guest-salary", "income");
  }

  for (const bill of expenses) {
    if (bill.expense_type !== "fixed_recurring" || bill.active === false || !bill.match_pattern) continue;
    const due = dayOnOrAfter(payday, Number(bill.expense_date.slice(8, 10)));
    if (iso(due) >= iso(now) || due < payday) continue;
    addTransaction(due, bill.label, bill.match_pattern, -Math.round(bill.amount * 100), bill.category_id ?? "", "expense");
  }

  const variableSpend = [
    { daysAgo: 2, label: "CARREFOUR", merchant: "CARREFOUR", cents: -6840, categoryId: "guest-groceries" },
    { daysAgo: 1, label: "SUSHI SHOP", merchant: "SUSHI SHOP", cents: -2450, categoryId: "guest-restaurants" },
    { daysAgo: 4, label: "TOTAL ENERGIES", merchant: "TOTAL", cents: -5120, categoryId: "guest-fuel" },
    { daysAgo: 3, label: "TABAC PRESSE", merchant: "TABAC", cents: -1240, categoryId: "guest-tobacco" },
  ];
  for (const spend of variableSpend) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - spend.daysAgo);
    if (date < payday || date > now) continue;
    addTransaction(date, spend.label, spend.merchant, spend.cents, spend.categoryId, "expense");
  }

  for (let monthsAgo = 1; monthsAgo < 4; monthsAgo += 1) {
    const paid = new Date(payday.getFullYear(), payday.getMonth() - monthsAgo, 26);
    addTransaction(new Date(paid.getFullYear(), paid.getMonth(), 28), "CARREFOUR", "CARREFOUR", -5400, "guest-groceries", "expense");
    addTransaction(new Date(paid.getFullYear(), paid.getMonth() + 1, 4), "TOTAL ENERGIES", "TOTAL", -4200, "guest-fuel", "expense");
    addTransaction(new Date(paid.getFullYear(), paid.getMonth() + 1, 11), "RESTAURANT", "RESTAURANT", -3100, "guest-restaurants", "expense");
  }

  const budgets = ["guest-groceries", "guest-restaurants", "guest-fuel", "guest-tobacco"].flatMap((categoryId) => {
    const amount = expenses.find((item) => item.category_id === categoryId)?.amount ?? 0;
    return [0, 1, 2, 3].map((monthsAgo) => {
      const month = shiftMonth(now, -monthsAgo);
      return {
        id: `guest-budget-${categoryId}-${monthsAgo}`,
        user_id: GUEST_USER_ID,
        category_id: categoryId,
        amount_cents: Math.round(amount * 100),
        currency: "EUR",
        effective_month: iso(month),
        active: true,
        forecast: "variable" as const,
        created_at: stamp,
        updated_at: stamp,
      };
    });
  });

  const snapshots = [1, 2, 3, 4].map((monthsAgo) => {
    const month = shiftMonth(now, -monthsAgo);
    const total = 1680 + monthsAgo * 40;
    return {
      id: `guest-snapshot-${monthsAgo}`,
      user_id: GUEST_USER_ID,
      month: iso(month),
      net_income: 2450,
      total_expenses: total,
      available: 2450 - total,
      created_at: stamp,
      updated_at: stamp,
    };
  });

  return {
    categories,
    expenses,
    transactions,
    budgets,
    openings: [{ month: iso(funded).slice(0, 7), amountCents: 45000 }],
    settings: {
      id: "guest-settings",
      user_id: GUEST_USER_ID,
      salary_net: 2450,
      tax_withholding_rate: null,
      currency: "EUR",
      month_start: "salary",
      created_at: stamp,
      updated_at: stamp,
    },
    snapshots,
  };
}

function load() {
  if (memory) return memory;
  if (typeof window !== "undefined") {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as GuestState;
        if (parsed.version === VERSION) {
          memory = parsed;
          return memory;
        }
      } catch {
        memory = null;
      }
    }
  }
  memory = { version: VERSION, ...buildGuestSeed(new Date()) };
  persist();
  return memory;
}

function persist() {
  if (typeof window !== "undefined" && memory) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
}

function withCategory<T extends { category_id: string | null }>(row: T) {
  const state = load();
  const category = state.categories.find((item) => item.id === row.category_id) ?? null;
  return { ...row, categories: category };
}

export function guestCategories() {
  return load().categories;
}

export function guestCreateCategory(input: Database["public"]["Tables"]["categories"]["Insert"]) {
  const now = new Date().toISOString();
  const category: Category = {
    id: `guest-cat-${Date.now()}`,
    name: input.name,
    name_en: input.name_en ?? null,
    name_fr: input.name_fr ?? input.name,
    color: input.color,
    parent_id: input.parent_id ?? null,
    user_id: GUEST_USER_ID,
    created_at: now,
    updated_at: now,
  };
  load().categories.push(category);
  persist();
  return category;
}

export function guestUpdateCategory(categoryId: string, updates: Database["public"]["Tables"]["categories"]["Update"]) {
  const category = load().categories.find((item) => item.id === categoryId);
  if (!category) throw new Error("Category not found");
  Object.assign(category, updates, { updated_at: new Date().toISOString() });
  persist();
  return category;
}

export function guestDeleteCategory(categoryId: string) {
  const state = load();
  state.categories = state.categories.filter((item) => item.id !== categoryId);
  persist();
}

export function guestExpenses() {
  return load().expenses.map((expense) => withCategory(expense));
}

export function guestExpensesByCategory() {
  const grouped = new Map<string, { name: string; total: number; color: string }>();
  for (const expense of load().expenses) {
    if (expense.active === false) continue;
    const category = load().categories.find((item) => item.id === expense.category_id);
    const name = category?.name || "Other";
    const current = grouped.get(name) ?? { name, total: 0, color: category?.color || "#A1A1A1" };
    current.total += Number(expense.amount);
    grouped.set(name, current);
  }
  const rows = [...grouped.values()];
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  return rows.map((row) => ({ ...row, percent: total > 0 ? (row.total / total) * 100 : 0 }));
}

export function guestCreateExpense(input: Database["public"]["Tables"]["expenses"]["Insert"]) {
  const now = new Date().toISOString();
  const expense: Expense = {
    id: `guest-exp-${Date.now()}`,
    user_id: GUEST_USER_ID,
    label: input.label,
    amount: input.amount,
    currency: input.currency ?? "EUR",
    category_id: input.category_id ?? null,
    expense_date: input.expense_date ?? iso(new Date()),
    active: input.active ?? true,
    expense_type: input.expense_type ?? "fixed_recurring",
    match_mode: input.match_mode ?? "none",
    match_pattern: input.match_pattern ?? null,
    amount_tolerance_cents: input.amount_tolerance_cents ?? 0,
    date_tolerance_days: input.date_tolerance_days ?? 2,
    created_at: now,
    updated_at: now,
  };
  load().expenses.unshift(expense);
  persist();
  return expense;
}

export function guestUpdateExpense(expenseId: string, updates: Database["public"]["Tables"]["expenses"]["Update"]) {
  const expense = load().expenses.find((item) => item.id === expenseId);
  if (!expense) throw new Error("Expense not found");
  Object.assign(expense, updates, { updated_at: new Date().toISOString() });
  persist();
  return withCategory(expense);
}

export function guestDeleteExpense(expenseId: string) {
  const state = load();
  state.expenses = state.expenses.filter((item) => item.id !== expenseId);
  persist();
}

export function guestTransactions(filters: { month?: string; categoryId?: string; start?: string; end?: string; uncategorized?: boolean }) {
  return load()
    .transactions
    .filter((row) => {
      if (filters.start && row.transaction_date < filters.start) return false;
      if (filters.end && row.transaction_date > filters.end) return false;
      if (filters.month && !filters.start && !row.transaction_date.startsWith(filters.month)) return false;
      if (filters.uncategorized) return row.category_id == null;
      if (filters.categoryId && row.category_id !== filters.categoryId) return false;
      return true;
    })
    .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date))
    .map((row) => {
      const category = load().categories.find((item) => item.id === row.category_id);
      return { ...row, categories: category ? { name: category.name, color: category.color } : null };
    });
}

export function guestUpdateTransactionCategory(transactionId: string, categoryId: string | null) {
  const transaction = load().transactions.find((item) => item.id === transactionId);
  if (!transaction) throw new Error("Transaction not found");
  transaction.category_id = categoryId;
  transaction.needs_review = false;
  persist();
}

export function guestClearTransactions() {
  const state = load();
  const removed = state.transactions.length;
  state.transactions = [];
  persist();
  return removed;
}

export function guestSettings() {
  return load().settings;
}

export function guestUpdateSettings(updates: Database["public"]["Tables"]["user_settings"]["Update"]) {
  Object.assign(load().settings, updates, { updated_at: new Date().toISOString() });
  persist();
  return load().settings;
}

export function guestBudgets() {
  return load().budgets;
}

export function guestSaveBudget(input: {
  categoryId: string;
  amountCents: number;
  currency: string;
  effectiveMonth: string;
  active?: boolean;
  forecast?: "variable" | "fixed";
}) {
  const state = load();
  const existing = state.budgets.find((budget) => budget.category_id === input.categoryId && budget.effective_month === input.effectiveMonth && budget.currency === input.currency);
  if (existing) {
    existing.amount_cents = input.amountCents;
    existing.active = input.active ?? true;
    existing.forecast = input.forecast ?? "variable";
  } else {
    state.budgets.push({
      id: `guest-budget-${Date.now()}`,
      user_id: GUEST_USER_ID,
      category_id: input.categoryId,
      amount_cents: input.amountCents,
      currency: input.currency,
      effective_month: input.effectiveMonth,
      active: input.active ?? true,
      forecast: input.forecast ?? "variable",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }
  persist();
}

export function guestDeleteBudget(budgetId: string) {
  const state = load();
  state.budgets = state.budgets.filter((budget) => budget.id !== budgetId);
  persist();
}

export function guestOpenings() {
  return load().openings;
}

export function guestSaveOpening(month: string, amountCents: number) {
  const state = load();
  const key = month.slice(0, 7);
  const existing = state.openings.find((opening) => opening.month === key);
  if (existing) existing.amountCents = amountCents;
  else state.openings.push({ month: key, amountCents });
  persist();
}

export function guestDeleteOpening(month: string) {
  const state = load();
  state.openings = state.openings.filter((opening) => opening.month !== month.slice(0, 7));
  persist();
}

export function guestSnapshots() {
  return load().snapshots;
}

export function guestSaveSnapshot(values: { netIncome: number; totalExpenses: number; available: number }) {
  const state = load();
  const month = iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const existing = state.snapshots.find((snapshot) => snapshot.month === month);
  if (existing) {
    existing.net_income = values.netIncome;
    existing.total_expenses = values.totalExpenses;
    existing.available = values.available;
  } else {
    state.snapshots.push({
      id: `guest-snapshot-${Date.now()}`,
      user_id: GUEST_USER_ID,
      month,
      net_income: values.netIncome,
      total_expenses: values.totalExpenses,
      available: values.available,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }
  persist();
}
