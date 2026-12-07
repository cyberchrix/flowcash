import { accountChoiceKey, knownAccounts } from "./accounts";
import { readPaydayRule, type PaydayRule } from "./salaryPeriod";

function key(userId: string, accountId: string) {
  return `availo.payday.${JSON.stringify([userId, accountId])}`;
}

export function accountPaydayRule(userId: string, accountId?: string | null): PaydayRule | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    const store = window.localStorage;
    const id = accountId || store.getItem(accountChoiceKey(userId, "selected")) || store.getItem(accountChoiceKey(userId, "default"));
    return id ? readPaydayRule(JSON.parse(store.getItem(key(userId, id)) ?? "null")) : null;
  } catch {
    return null;
  }
}

export function saveAccountPaydayRule(userId: string, accountId: string, rule: PaydayRule | null) {
  if (rule) window.localStorage.setItem(key(userId, accountId), JSON.stringify(rule));
  else window.localStorage.removeItem(key(userId, accountId));
}

export function accountPaydayRules(userId: string): ReadonlyMap<string, PaydayRule> {
  const rules = new Map<string, PaydayRule>();
  for (const { id } of knownAccounts(userId)) {
    const rule = accountPaydayRule(userId, id);
    if (rule) rules.set(id, rule);
  }
  return rules;
}
