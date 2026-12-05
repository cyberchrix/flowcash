"use client";

import { Odometer } from "@/components/finance/Odometer";
import { DonutSlice } from "@/lib/finance/categoryDonut";

export type DonutLegendItem = DonutSlice & { name: string; color: string };

export function CategoryDonutCard({
  title,
  totalLabel,
  emptyLabel,
  totalCents,
  slices,
  selected,
  onSelect,
  money,
}: {
  title: string;
  totalLabel: string;
  emptyLabel: string;
  totalCents: number;
  slices: DonutLegendItem[];
  selected: string | null;
  onSelect: (id: string) => void;
  money: (cents: number) => string;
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
      <h2 className="text-[17px] font-semibold leading-snug tracking-tight text-gray-900 dark:text-white">{title}</h2>
      {slices.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">{emptyLabel}</p>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-4 min-[360px]:flex-row min-[360px]:items-center">
          <div className="relative h-40 w-40 shrink-0">
            <svg viewBox="0 0 140 140" className="h-full w-full" role="img" aria-label={title}>
              <g transform="rotate(-90 70 70)">
                {marks.map((mark) => (
                  <circle
                    key={mark.id}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={mark.color}
                    strokeWidth="14"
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
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
              <p className="text-[15px] font-bold leading-none tracking-tight text-gray-900 dark:text-white">
                <Odometer value={money(totalCents)} />
              </p>
              <p className="mt-1 text-[11px] text-gray-500">{totalLabel}</p>
            </div>
          </div>
          <div className="w-full min-w-0 flex-1 space-y-3">
            {slices.map((slice) => {
              const active = selected === slice.id;
              return (
                <button key={slice.id} type="button" onClick={() => onSelect(slice.id)} aria-pressed={active} className="flex w-full items-center gap-2 text-left text-sm">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} />
                  <span className={`min-w-0 flex-1 truncate ${active ? "text-white" : "text-gray-900 dark:text-gray-200"}`}>{slice.name}</span>
                  <span className="shrink-0 tabular-nums text-gray-900 dark:text-white">{money(slice.amountCents)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
