"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BuildingLibraryIcon } from "@heroicons/react/24/outline";

function menuPosition(trigger: HTMLButtonElement) {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(256, window.innerWidth - 16);
  const below = window.innerHeight - rect.bottom - 16;
  const above = rect.top - 16;
  const opensAbove = below < 240 && above > below;
  return {
    left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
    width,
    maxHeight: Math.min(320, Math.max(0, opensAbove ? above : below)),
    top: opensAbove ? undefined : rect.bottom + 8,
    bottom: opensAbove ? window.innerHeight - rect.top + 8 : undefined,
  };
}

export function AccountSelect({
  accounts,
  selectedId,
  defaultId,
  onSelect,
  chooseLabel,
  defaultLabel,
  fallbackName,
  disabled = false,
  iconOnly = false,
}: {
  accounts: { id: string; name: string }[];
  selectedId: string;
  defaultId: string;
  onSelect: (id: string) => void;
  chooseLabel: string;
  defaultLabel: string;
  fallbackName: string;
  disabled?: boolean;
  iconOnly?: boolean;
}) {
  const [position, setPosition] = useState<ReturnType<typeof menuPosition> | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const open = position !== null && !disabled && accounts.length >= 2;
  useEffect(() => {
    if (!open) return;
    const option = menuRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
      ?? menuRef.current?.querySelector<HTMLButtonElement>("button");
    option?.focus({ preventScroll: true });
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setPosition(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setPosition(null);
      triggerRef.current?.focus();
    };
    const onScroll = (event: Event) => {
      if (event.target !== menuRef.current) setPosition(null);
    };
    const onResize = () => setPosition(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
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
  const triggerLabel = iconOnly && current ? `${chooseLabel} · ${current.title}` : chooseLabel;
  return (
    <div>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={triggerLabel}
        title={iconOnly ? triggerLabel : undefined}
        onClick={(event) => setPosition(open ? null : menuPosition(event.currentTarget))}
        className={iconOnly
          ? "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          : "inline-flex max-w-full items-center gap-1 text-[15px] font-medium text-[#6B7280] dark:text-[#A6ADBE]"}
      >
        {iconOnly ? <BuildingLibraryIcon aria-hidden="true" className="size-5" /> : (
          <>
            <span className="truncate">{current?.title || fallbackName}</span>
            <svg aria-hidden="true" viewBox="0 0 16 16" className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}>
              <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </>
        )}
      </button>
      {open && createPortal(
        <ul ref={menuRef} role="listbox" aria-label={chooseLabel} style={position} className="fixed z-[75] overflow-y-auto overscroll-contain rounded-2xl border border-[#E6E8EE] bg-white py-1 shadow-lg dark:border-[#30323B] dark:bg-[#17191F]">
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
                    setPosition(null);
                    triggerRef.current?.focus();
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left"
                >
                  <span className="min-w-0">
                    <span className="block wrap-anywhere text-sm font-medium text-[#111827] dark:text-white">{account.title}</span>
                    {account.id === defaultId && <span className="block text-xs text-[#9299AC]">{defaultLabel}</span>}
                  </span>
                  {selected && <span aria-hidden="true" className="text-[#A78BFA]">✓</span>}
                </button>
              </li>
            );
          })}
        </ul>,
        document.body
      )}
    </div>
  );
}
