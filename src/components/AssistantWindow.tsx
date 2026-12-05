"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChatBubbleLeftRightIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useAuth } from "@/hooks/useAuth";
import { useDiscreet } from "@/hooks/useDiscreet";
import { useLocale } from "@/contexts/LocaleContext";
import { isGuestUser } from "@/lib/guest/session";
import { guestCategories, guestTransactions } from "@/lib/guest/data";
import { AssistantChart, AssistantBar } from "@/lib/finance/assistantChart";
import { assistantBlocks } from "@/lib/finance/assistantReply";
import { operationsFromBank } from "@/lib/finance/spendingAgent";
import { formatMoney, formatShortMonth } from "@/lib/i18n/messages";

type Turn = { role: "user" | "assistant"; content: string; chart?: AssistantChart | null };

function replyText(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => (
    part.startsWith("**") && part.endsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong> : <span key={index}>{part}</span>
  ));
}

function chartLabel(label: string, locale: "fr" | "en") {
  return /^\d{4}-\d{2}$/.test(label) ? formatShortMonth(label, locale).replace(".", "") : label;
}

function AssistantHistogram({ bars, locale }: { bars: AssistantBar[]; locale: "fr" | "en" }) {
  const max = Math.max(...bars.map((bar) => bar.cents), 1);
  return (
    <div className="mt-3 flex items-end gap-1.5 border-t border-gray-200 pt-3 dark:border-white/10">
      {bars.map((bar) => (
        <div key={bar.label} className="flex min-w-0 flex-1 flex-col items-center">
          <span className="max-w-full truncate text-[10px] tabular-nums text-gray-500">{formatMoney(bar.cents, locale)}</span>
          <div className="mt-1 w-full rounded-t-md bg-[#6D4AFF]" style={{ height: `${Math.round(Math.max(bar.cents / max, 0.08) * 88)}px` }} />
          <span className="mt-1 max-w-full truncate text-[10px] text-gray-500">{chartLabel(bar.label, locale)}</span>
        </div>
      ))}
    </div>
  );
}

function AssistantBars({ bars, locale }: { bars: AssistantBar[]; locale: "fr" | "en" }) {
  const max = Math.max(...bars.map((bar) => bar.cents), 1);
  return (
    <div className="space-y-2">
      {bars.map((bar) => (
        <div key={bar.label}>
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="min-w-0 truncate">{bar.label}</span>
            <span className="shrink-0 tabular-nums text-gray-500">{formatMoney(bar.cents, locale)}</span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
            <div className="h-full rounded-full bg-[#6D4AFF]" style={{ width: `${Math.max((bar.cents / max) * 100, 4)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function readChart(value: unknown): AssistantChart | null {
  if (!value || typeof value !== "object") return null;
  const chart = value as { type?: unknown; bars?: unknown };
  if ((chart.type !== "histogram" && chart.type !== "bars") || !Array.isArray(chart.bars)) return null;
  const bars = chart.bars.flatMap((bar) => {
    if (!bar || typeof bar !== "object") return [];
    const row = bar as { label?: unknown; cents?: unknown };
    if (typeof row.label !== "string" || typeof row.cents !== "number" || row.cents <= 0) return [];
    return [{ label: row.label, cents: row.cents }];
  });
  return bars.length >= 2 ? { type: chart.type, bars } : null;
}

function AssistantReply({ text, chart, locale }: { text: string; chart?: AssistantChart | null; locale: "fr" | "en" }) {
  return (
    <div className="space-y-2">
      {assistantBlocks(text).map((block, index) => block.type === "paragraph" ? (
        <p key={index}>{replyText(block.text)}</p>
      ) : block.ordered ? (
        <ol key={index} className="list-decimal space-y-1 pl-4">
          {block.items.map((item, itemIndex) => <li key={itemIndex}>{replyText(item)}</li>)}
        </ol>
      ) : (
        <ul key={index} className="list-disc space-y-1 pl-4">
          {block.items.map((item, itemIndex) => <li key={itemIndex}>{replyText(item)}</li>)}
        </ul>
      ))}
      {chart?.type === "histogram" && <AssistantHistogram bars={chart.bars} locale={locale} />}
      {chart?.type === "bars" && <AssistantBars bars={chart.bars} locale={locale} />}
    </div>
  );
}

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
  const memory = useRef<{ role: "user" | "assistant"; content: string }[]>([]);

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
    const history = [...memory.current, { role: "user" as const, content }];
    memory.current = history;
    setTurns((current) => [...current, { role: "user", content }]);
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
          messages: history,
        }),
      });
      const payload = await response.json().catch(() => null);
      const reply = typeof payload?.reply === "string"
        ? payload.reply
        : t(payload?.error === "credit" ? "assistantCredit" : payload?.error === "auth" ? "assistantSignIn" : "assistantUnavailable");
      memory.current = [...memory.current, { role: "assistant", content: reply }];
      setTurns((current) => [...current, { role: "assistant", content: reply, chart: readChart(payload?.chart) }]);
    } catch {
      const reply = t("assistantUnavailable");
      memory.current = [...memory.current, { role: "assistant", content: reply }];
      setTurns((current) => [...current, { role: "assistant", content: reply }]);
    } finally {
      setPending(false);
    }
  }

  function clearChat() {
    setTurns([]);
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
              <div className="flex items-center gap-1">
                {turns.length > 0 && (
                  <button type="button" onClick={clearChat} disabled={pending} className="rounded-full px-2 py-1 text-xs font-medium text-gray-500 hover:bg-gray-100 disabled:opacity-50 dark:hover:bg-white/10">
                    {t("clear")}
                  </button>
                )}
                <button type="button" onClick={() => setOpen(false)} aria-label={t("close")} className="rounded-full p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10">
                  <XMarkIcon className="h-5 w-5" />
                </button>
              </div>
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
                <div key={`${turn.role}-${index}`} className={`max-w-[92%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${turn.role === "user" ? "ml-auto bg-[#6D4AFF] text-white" : "w-full bg-gray-100 text-gray-900 dark:bg-[#262A35] dark:text-gray-100"}`}>
                  {turn.role === "assistant" ? <AssistantReply text={turn.content} chart={turn.chart} locale={locale} /> : turn.content}
                </div>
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
