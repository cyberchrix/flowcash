"use client";

import { useEffect, useRef, useState } from "react";

export function AccountSelect({
  accounts,
  selectedId,
  defaultId,
  onSelect,
  chooseLabel,
  defaultLabel,
  fallbackName,
}: {
  accounts: { id: string; name: string }[];
  selectedId: string;
  defaultId: string;
  onSelect: (id: string) => void;
  chooseLabel: string;
  defaultLabel: string;
  fallbackName: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (accounts.length < 2) return null;
  const nameCount = new Map<string, number>();
  for (const account of accounts) nameCount.set(account.name, (nameCount.get(account.name) ?? 0) + 1);
  const labeled = accounts.map((account) => {
    const number = account.id.split("\u0000")[0];
    const shared = (nameCount.get(account.name) ?? 0) > 1 && number;
    return { ...account, title: shared ? `${account.name || fallbackName} · ${number.slice(-4)}` : (account.name || fallbackName) };
  });
  const current = labeled.find((account) => account.id === selectedId);
  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={chooseLabel}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex max-w-full items-center gap-1 text-[15px] font-medium text-[#6B7280] dark:text-[#A6ADBE]"
      >
        <span className="truncate">{current?.title || fallbackName}</span>
        <svg aria-hidden="true" viewBox="0 0 16 16" className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}>
          <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul role="listbox" aria-label={chooseLabel} className="absolute left-0 z-30 mt-2 w-64 overflow-hidden rounded-2xl border border-[#E6E8EE] bg-white py-1 shadow-lg dark:border-[#30323B] dark:bg-[#17191F]">
          {labeled.map((account) => {
            const selected = account.id === selectedId;
            return (
              <li key={account.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onSelect(account.id);
                    setOpen(false);
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-[#111827] dark:text-white">{account.title}</span>
                    {account.id === defaultId && <span className="block text-xs text-[#9299AC]">{defaultLabel}</span>}
                  </span>
                  {selected && <span aria-hidden="true" className="text-[#A78BFA]">✓</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
