"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChatBubbleLeftRightIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useAuth } from "@/hooks/useAuth";
import { useDiscreet } from "@/hooks/useDiscreet";
import { useLocale } from "@/contexts/LocaleContext";
import { isGuestUser } from "@/lib/guest/session";
import { guestCategories, guestTransactions } from "@/lib/guest/data";
import { operationsFromBank } from "@/lib/finance/spendingAgent";

type Turn = { role: "user" | "assistant"; content: string };

export function AssistantWindow() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { locale, t } = useLocale();
  const { discreet } = useDiscreet();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const openWindow = () => setOpen(true);
    window.addEventListener("availo-open-assistant", openWindow);
    return () => window.removeEventListener("availo-open-assistant", openWindow);
  }, []);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [turns, pending, open]);

  if (pathname === "/auth" || !user) return null;

  async function ask(question: string) {
    const content = question.trim();
    if (!content || pending || !user) return;
    const next = [...turns, { role: "user" as const, content }];
    setTurns(next);
    setDraft("");
    setPending(true);
    try {
      const guest = isGuestUser(user.id);
      const response = await fetch("/api/assistant", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locale,
          discreet,
          monthStart: window.localStorage.getItem("availo.month-start") === "calendar" ? "calendar" : "salary",
          source: guest ? "guest" : "account",
          operations: guest ? operationsFromBank(guestTransactions({ start: "2024-01-01", end: "2099-12-31" }), guestCategories(), locale) : undefined,
          messages: next,
        }),
      });
      const payload = await response.json().catch(() => null);
      const reply = typeof payload?.reply === "string"
        ? payload.reply
        : t(payload?.error === "credit" ? "assistantCredit" : payload?.error === "auth" ? "assistantSignIn" : "assistantUnavailable");
      setTurns((current) => [...current, { role: "assistant", content: reply }]);
    } catch {
      setTurns((current) => [...current, { role: "assistant", content: t("assistantUnavailable") }]);
    } finally {
      setPending(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(draft);
  }

  const suggestions = [t("askThisMonth"), t("askCategories"), t("askCompare")];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex justify-center lg:left-60 lg:justify-start">
      <div className="flex w-full max-w-md justify-end px-4 pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:w-[min(72rem,calc(100vw-15rem))] lg:max-w-none lg:px-8 lg:pb-6">
        <div ref={panel} className="flex w-fit flex-col items-end">
        {open && (
          <section role="dialog" aria-label={t("assistant")} className="pointer-events-auto mb-3 flex h-[min(32rem,calc(100dvh-9rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-[28px] border border-gray-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#17191F]">
            <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-white/10">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t("assistant")}</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("close")} className="rounded-full p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10">
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>
            <div ref={thread} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              <p className="text-sm text-gray-500">{t("assistantIntro")}</p>
              {turns.length === 0 && (
                <div className="flex flex-col items-start gap-2">
                  {suggestions.map((suggestion) => (
                    <button key={suggestion} type="button" onClick={() => void ask(suggestion)} className="rounded-full border border-gray-200 px-3 py-2 text-left text-sm text-gray-800 dark:border-white/10 dark:text-gray-100">
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
              {turns.map((turn, index) => (
                <p key={`${turn.role}-${index}`} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${turn.role === "user" ? "ml-auto bg-[#6D4AFF] text-white" : "bg-gray-100 text-gray-900 dark:bg-[#262A35] dark:text-gray-100"}`}>
                  {turn.content}
                </p>
              ))}
              {pending && <p className="text-sm text-gray-500">{t("assistantThinking")}</p>}
            </div>
            <form onSubmit={submit} className="flex shrink-0 gap-2 border-t border-gray-200 px-3 py-3 dark:border-white/10">
              <input
                ref={input}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={t("assistantPlaceholder")}
                className="min-w-0 flex-1 rounded-2xl border border-gray-200 bg-white px-3 py-3 text-base text-gray-900 outline-none dark:border-white/10 dark:bg-[#262A35] dark:text-white"
                disabled={pending}
              />
              <button type="submit" disabled={pending || !draft.trim()} className="rounded-2xl bg-[#6D4AFF] px-4 text-sm font-medium text-white disabled:opacity-50">
                {t("assistantSend")}
              </button>
            </form>
          </section>
        )}
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-label={t("assistant")}
          className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#6D4AFF] text-white shadow-lg"
        >
          {open ? <XMarkIcon className="h-6 w-6" /> : <ChatBubbleLeftRightIcon className="h-6 w-6" />}
        </button>
        </div>
      </div>
    </div>
  );
}
