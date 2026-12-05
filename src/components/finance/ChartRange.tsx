"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { useLocale } from "@/contexts/LocaleContext";
import { formatMonthLabel, formatShortMonth } from "@/lib/i18n/messages";

function titled(value: string, locale: string) {
  return value.charAt(0).toLocaleUpperCase(locale) + value.slice(1);
}

export function ChartRange({
  start,
  end,
  year,
  onYear,
  onRange,
  onReset,
}: {
  start: string;
  end: string;
  year: number;
  onYear: (year: number) => void;
  onRange: (start: string, end: string) => void;
  onReset: () => void;
}) {
  const { locale, t } = useLocale();
  const anchor = useRef<string | null>(null);
  const months = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
  const title = start === end
    ? titled(formatMonthLabel(start, locale), locale === "fr" ? "fr" : "en")
    : t("chartRange", {
      start: titled(formatMonthLabel(start, locale), locale === "fr" ? "fr" : "en"),
      end: titled(formatMonthLabel(end, locale), locale === "fr" ? "fr" : "en"),
    });

  const apply = (month: string) => {
    const origin = anchor.current ?? month;
    onRange(origin <= month ? origin : month, origin <= month ? month : origin);
  };

  const monthAt = (event: ReactPointerEvent<HTMLDivElement>) => {
    const node = document.elementFromPoint(event.clientX, event.clientY);
    return node?.closest<HTMLElement>("[data-month]")?.dataset.month ?? null;
  };

  return (
    <section
      className="rounded-[28px] border border-gray-200 bg-white px-4 py-4 dark:border-white/10 dark:bg-[#17191F]"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <p className="text-sm text-[#5C6B8A] dark:text-gray-400">{title}</p>
      <div className="mt-4 flex items-center gap-1">
        <button type="button" aria-label={t("previousYear")} onClick={() => onYear(year - 1)} className="flex h-8 w-6 items-center justify-center text-[#1B2A44] dark:text-white">
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M7.5 2.25 3.75 6l3.75 3.75" />
          </svg>
        </button>
        <p className="w-12 text-center text-lg font-semibold tracking-tight text-[#1B2A44] dark:text-white">{year}</p>
        <button type="button" aria-label={t("nextYear")} onClick={() => onYear(year + 1)} className="flex h-8 w-6 items-center justify-center text-[#1B2A44] dark:text-white">
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4.5 2.25 8.25 6 4.5 9.75" />
          </svg>
        </button>
        <button type="button" aria-label={t("chartThisYear")} onClick={onReset} className="flex h-8 w-8 items-center justify-center text-[#8B93A7]">
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
            <path d="M10 2.4 12.1 7.6l5.5.5-4.2 3.6 1.3 5.3L10 14.2 5.3 17l1.3-5.3L2.4 8.1l5.5-.5L10 2.4Z" />
          </svg>
        </button>
      </div>
      <div
        className="mt-3 flex flex-wrap gap-1"
          onPointerDown={(event) => {
            const month = monthAt(event);
            if (!month) return;
            anchor.current = month;
            event.currentTarget.setPointerCapture(event.pointerId);
            onRange(month, month);
          }}
          onPointerMove={(event) => {
            if (!anchor.current) return;
            const month = monthAt(event);
            if (month) apply(month);
          }}
          onPointerUp={() => {
            anchor.current = null;
          }}
          onPointerCancel={() => {
            anchor.current = null;
          }}
        >
          {months.map((month) => {
            const selected = month >= start && month <= end;
            return (
              <button
                key={month}
                type="button"
                data-month={month}
                aria-pressed={selected}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide ${
                  selected
                    ? "bg-[#1B2A44] text-white dark:bg-[#E8EEF8] dark:text-[#1B2A44]"
                    : "text-[#8B93A7]"
                }`}
              >
                {formatShortMonth(month, locale)}
              </button>
            );
          })}
      </div>
      <p className="mt-3 text-center text-xs text-[#5C6B8A] dark:text-gray-500">{t("chartRangeHint")}</p>
    </section>
  );
}
