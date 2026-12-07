export type BankAccount = {
  id: string;
  name: string;
  operations: number;
  latest: string;
};

export function accountCatalogKey(userId: string) {
  return `availo.account-catalog.${userId}`;
}

export function accountChoiceKey(userId: string, kind: "selected" | "default") {
  return `availo.account.${kind}.${userId}`;
}

export function accountKey(number?: string | null, label?: string | null) {
  const id = `${(number ?? "").trim()}\u0000${(label ?? "").trim()}`;
  return id === "\u0000" ? "account" : id;
}

export function openingApplies(accountIds: string[], selectedId: string, defaultId: string) {
  const distinct = [...new Set(accountIds.filter((id) => id.length > 0))];
  if (distinct.length <= 1) return true;
  const selected = selectedId || defaultId;
  return selected === (defaultId || distinct[0]);
}

export function accountName(number?: string | null, label?: string | null) {
  return (label ?? "").trim() || (number ?? "").trim();
}

export function collectAccounts(rows: { accountId: string; accountName: string; date: string }[]): BankAccount[] {
  const byId = new Map<string, BankAccount>();
  for (const row of rows) {
    const current = byId.get(row.accountId) ?? { id: row.accountId, name: row.accountName, operations: 0, latest: "" };
    current.operations += 1;
    if (row.accountName) current.name = row.accountName;
    if (row.date > current.latest) current.latest = row.date;
    byId.set(row.accountId, current);
  }
  return [...byId.values()].sort((left, right) => right.operations - left.operations || right.latest.localeCompare(left.latest) || left.name.localeCompare(right.name));
}

export function settleAccounts(accounts: BankAccount[], selectedId: string | null, defaultId: string | null) {
  if (accounts.length === 0) return { selectedId: "", defaultId: "" };
  const knownDefault = defaultId && accounts.some((account) => account.id === defaultId) ? defaultId : accounts[0].id;
  const selected = selectedId && accounts.some((account) => account.id === selectedId) ? selectedId : knownDefault;
  return { selectedId: selected, defaultId: knownDefault };
}

type AccountStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
};

const LEGACY_KEYS = ["availo.account-catalog", "availo.account", "availo.default-account"];

function readCatalog(store: AccountStore, userId: string): { id: string; name: string }[] {
  try {
    const parsed = JSON.parse(store.getItem(accountCatalogKey(userId)) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === "string" && typeof item.name === "string");
  } catch {
    return [];
  }
}

export function knownAccounts(userId: string) {
  return typeof window === "undefined" ? [] : readCatalog(window.localStorage, userId);
}

function sortAccounts(accounts: BankAccount[]) {
  return accounts.sort((left, right) => right.operations - left.operations || right.latest.localeCompare(left.latest) || left.name.localeCompare(right.name));
}

export function rememberAccounts(userId: string, found: BankAccount[], store: AccountStore | null = typeof window === "undefined" ? null : window.localStorage) {
  if (!userId || !store) return sortAccounts([...found]);
  const byId = new Map(found.map((account) => [account.id, account]));
  for (const saved of readCatalog(store, userId)) {
    if (!byId.has(saved.id)) byId.set(saved.id, { id: saved.id, name: saved.name, operations: 0, latest: "" });
  }
  const accounts = sortAccounts([...byId.values()]);
  store.setItem(accountCatalogKey(userId), JSON.stringify(accounts.map((account) => ({ id: account.id, name: account.name }))));
  for (const key of LEGACY_KEYS) store.removeItem?.(key);
  return accounts;
}
