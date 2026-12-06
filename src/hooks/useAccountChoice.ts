"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { accountChoiceKey, BankAccount, settleAccounts } from "@/lib/finance/accounts";

function readChoice(userId: string) {
  if (!userId || typeof window === "undefined") return { selectedId: null, defaultId: null };
  return {
    selectedId: window.localStorage.getItem(accountChoiceKey(userId, "selected")),
    defaultId: window.localStorage.getItem(accountChoiceKey(userId, "default")),
  };
}

export function useAccountChoice() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const [choice, setChoice] = useState(() => readChoice(userId));

  useEffect(() => {
    const read = () => setChoice(readChoice(userId));
    read();
    window.addEventListener("availo-account", read);
    return () => window.removeEventListener("availo-account", read);
  }, [userId]);

  const selectAccount = useCallback((id: string) => {
    if (!userId) return;
    window.localStorage.setItem(accountChoiceKey(userId, "selected"), id);
    window.dispatchEvent(new Event("availo-account"));
  }, [userId]);

  const ensureChoice = useCallback((accounts: BankAccount[]) => {
    if (!userId) return settleAccounts(accounts, null, null);
    const selectedKey = accountChoiceKey(userId, "selected");
    const defaultKey = accountChoiceKey(userId, "default");
    const settled = settleAccounts(accounts, window.localStorage.getItem(selectedKey), window.localStorage.getItem(defaultKey));
    if (!settled.selectedId) return settled;
    let changed = false;
    if (settled.defaultId !== window.localStorage.getItem(defaultKey)) {
      window.localStorage.setItem(defaultKey, settled.defaultId);
      changed = true;
    }
    if (settled.selectedId !== window.localStorage.getItem(selectedKey)) {
      window.localStorage.setItem(selectedKey, settled.selectedId);
      changed = true;
    }
    if (changed) window.dispatchEvent(new Event("availo-account"));
    return settled;
  }, [userId]);

  return { selectedId: choice.selectedId, defaultId: choice.defaultId, selectAccount, ensureChoice };
}
