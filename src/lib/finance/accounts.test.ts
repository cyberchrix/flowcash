import { describe, expect, it } from "vitest";
import { accountCatalogKey, collectAccounts, openingApplies, rememberAccounts, settleAccounts } from "./accounts";

describe("bank accounts", () => {
  const courant = { accountId: "0001\u0000Compte courant", accountName: "Compte courant", date: "2026-12-01" };
  const livret = { accountId: "0002\u0000Livret", accountName: "Livret", date: "2026-11-01" };

  it("keeps the busiest account first so it can be the default", () => {
    const accounts = collectAccounts([livret, courant, { ...courant, date: "2026-12-05" }]);
    expect(accounts.map((account) => account.name)).toEqual(["Compte courant", "Livret"]);
    expect(accounts[0].operations).toBe(2);
  });

  it("uses the stored default, and otherwise the busiest account", () => {
    const accounts = collectAccounts([courant, courant, livret]);
    expect(settleAccounts(accounts, null, null)).toEqual({ selectedId: accounts[0].id, defaultId: accounts[0].id });
    expect(settleAccounts(accounts, livret.accountId, accounts[0].id).selectedId).toBe(livret.accountId);
    expect(settleAccounts(accounts, "missing", accounts[0].id).selectedId).toBe(accounts[0].id);
  });

  it("keeps each user's account catalog separate", () => {
    const memory = new Map<string, string>();
    const store = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
      removeItem: (key: string) => {
        memory.delete(key);
      },
    };
    const guest = collectAccounts([courant]);
    const bank = collectAccounts([livret]);
    store.setItem("availo.account-catalog", JSON.stringify([{ id: courant.accountId, name: "Compte courant" }]));
    rememberAccounts("guest", guest, store);
    rememberAccounts("user", bank, store);
    expect(rememberAccounts("user", [], store).map((account) => account.name)).toEqual(["Livret"]);
    expect(rememberAccounts("guest", [], store).map((account) => account.name)).toEqual(["Compte courant"]);
    expect(accountCatalogKey("guest")).not.toBe(accountCatalogKey("user"));
    expect(store.getItem("availo.account-catalog")).toBeNull();
  });

  it("keeps the opening balance on the default account when several exist", () => {
    expect(openingApplies(["a", "b"], "a", "a")).toBe(true);
    expect(openingApplies(["a", "b"], "b", "a")).toBe(false);
    expect(openingApplies(["a"], "b", "a")).toBe(true);
  });
});
