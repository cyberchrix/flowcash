"use client";

import { Odometer } from "@/components/finance/Odometer";
import { DonutSlice } from "@/lib/finance/categoryDonut";

export type DonutLegendItem = DonutSlice & { name: string; color: string };

export function CategoryDonutCard({
  title,
  periodLabel,
  totalLabel,
  emptyLabel,
  totalCents,
  slices,
  selected,
  onSelect,
  money,
  shareLabel,
}: {
  title: string;
  periodLabel: string;
  totalLabel: string;
  emptyLabel: string;
  totalCents: number;
  slices: DonutLegendItem[];
  selected: string | null;
  onSelect: (id: string) => void;
  money: (cents: number) => string;
  shareLabel: (percent: number, count: number) => string;
}) {
  const radius = 52;
  const gap = slices.length > 1 ? 4 : 0;
  const circumference = 2 * Math.PI * radius;
  const marks = slices.reduce<{ cursor: number; items: { id: string; length: number; offset: number; color: string }[] }>((state, slice) => {
    const share = totalCents > 0 ? slice.amountCents / totalCents : 0;
    const raw = share * circumference;
    const length = Math.max(raw - gap, 0);
    return {
      cursor: state.cursor + raw,
      items: [...state.items, {
        id: slice.id,
        length,
        offset: state.cursor,
        color: slice.color,
      }],
    };
  }, { cursor: 0, items: [] }).items;

  return (
    <section className="rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="inline-flex min-w-0 items-center gap-1 text-sm font-medium text-gray-500">
          <span className="truncate">{title}</span>
          <span aria-hidden="true">›</span>
        </h2>
        <p className="shrink-0 text-sm text-gray-500">{periodLabel}</p>
      </div>
      {slices.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">{emptyLabel}</p>
      ) : (
        <>
          <p className="mt-4 text-[32px] font-bold leading-none tracking-tight text-gray-900 dark:text-white">
            <Odometer value={money(totalCents)} />
          </p>
          <p className="mt-1 text-sm text-gray-500">{totalLabel}</p>
          <div className="mt-4 flex items-center gap-4">
            <svg viewBox="0 0 140 140" className="h-32 w-32 shrink-0" role="img" aria-label={title}>
              <g transform="rotate(-90 70 70)">
                {marks.map((mark) => (
                  <circle
                    key={mark.id}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={mark.color}
                    strokeWidth="16"
                    strokeLinecap="butt"
                    strokeDasharray={`${mark.length} ${circumference - mark.length}`}
                    strokeDashoffset={-mark.offset}
                    className={`cursor-pointer ${selected && selected !== mark.id ? "opacity-35" : ""}`}
                    style={{ pointerEvents: "stroke" }}
                    onClick={() => onSelect(mark.id)}
                  />
                ))}
              </g>
            </svg>
            <div className="min-w-0 flex-1 space-y-3">
              {slices.map((slice) => {
                const active = selected === slice.id;
                const percent = Math.round(slice.share * 100);
                return (
                  <button key={slice.id} type="button" onClick={() => onSelect(slice.id)} aria-pressed={active} className="flex w-full items-start gap-2 text-left">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className={`min-w-0 truncate text-sm ${active ? "font-semibold text-gray-900 dark:text-white" : "text-gray-700 dark:text-gray-200"}`}>{slice.name}</span>
                        <span className="shrink-0 text-sm tabular-nums text-gray-900 dark:text-white">{money(slice.amountCents)}</span>
                      </span>
                      <span className="mt-0.5 block text-sm leading-snug text-gray-500">{shareLabel(percent, slice.count)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
