"use client";

import Link from "next/link";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { Odometer } from "@/components/finance/Odometer";
import { displayPercents, DonutSlice } from "@/lib/finance/categoryDonut";

export type DonutLegendItem = DonutSlice & { name: string; color: string };

const shell = "rounded-[24px] border border-[#E6E8EE] bg-white px-5 py-3 dark:border-[#30323B] dark:bg-[#12141A]";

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
  href,
  selectedOperations,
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
  href?: string;
  selectedOperations?: { href: string; label: (name: string) => string };
}) {
  const radius = 68;
  const width = 22;
  const gap = slices.length > 1 ? 5 : 0;
  const circumference = 2 * Math.PI * radius;
  const marks = slices.reduce<{ cursor: number; items: { id: string; length: number; offset: number; color: string }[] }>((state, slice) => {
    const share = totalCents > 0 ? slice.amountCents / totalCents : 0;
    const raw = share * circumference;
    const length = Math.max(raw - gap, 0);
    return {
      cursor: state.cursor + raw,
      items: [...state.items, { id: slice.id, length, offset: state.cursor, color: slice.color }],
    };
  }, { cursor: 0, items: [] }).items;
  const percents = displayPercents(slices.map((slice) => slice.amountCents));
  const active = slices.find((slice) => slice.id === selected) ?? null;
  const centerCents = active ? active.amountCents : totalCents;
  const centerCaption = active ? active.name : totalLabel;
  const centerValue = money(centerCents);
  const centerSize = centerValue.length > 14 ? "text-[13px]" : centerValue.length > 11 ? "text-[14px]" : "text-[16px]";

  return (
    <section className={shell}>
      <h2 className="text-[17px] font-semibold leading-none text-[#111827] dark:text-[#F8F9FC]">
        {href ? (
          <Link href={href} className="inline-flex items-center gap-1">
            <span>{title}</span>
            <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5 text-[#9299AC]">
              <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        ) : (
          <span className="inline-flex items-center gap-1">
            <span>{title}</span>
            <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5 text-[#9299AC]">
              <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        )}
      </h2>
      <p className="mt-1 text-[15px] text-[#6B7280] dark:text-[#9299AC]">{periodLabel}</p>
      {slices.length === 0 ? (
        <p className="mt-6 text-sm text-[#6B7280] dark:text-[#A6ADBE]">{emptyLabel}</p>
      ) : (
        <>
          <div className="relative mx-auto mt-6 h-[168px] w-[168px]">
            <svg viewBox="0 0 180 180" className="h-full w-full" role="img" aria-label={title}>
              <g transform="rotate(-90 90 90)">
                {marks.map((mark) => (
                  <circle
                    key={`${mark.id}:${mark.length}`}
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="none"
                    stroke={mark.color}
                    strokeWidth={width}
                    strokeLinecap="butt"
                    strokeDasharray={`${mark.length} ${circumference}`}
                    strokeDashoffset={-mark.offset}
                    className={`availo-ring cursor-pointer transition-opacity duration-200 ease-out ${selected && selected !== mark.id ? "opacity-30" : "opacity-100"}`}
                    style={{ ["--ring" as string]: String(circumference), ["--draw" as string]: String(mark.length), pointerEvents: "stroke" }}
                    onClick={() => onSelect(mark.id)}
                  />
                ))}
              </g>
            </svg>
            <div className="pointer-events-none absolute inset-[38px] flex flex-col items-center justify-center text-center">
              <p className={`${centerSize} font-bold leading-none tracking-tight text-[#111827] dark:text-[#F8F9FC]`}>
                <Odometer value={centerValue} />
              </p>
              <p className="mt-1 line-clamp-2 max-w-full wrap-anywhere text-[12px] leading-tight text-[#6B7280] dark:text-[#9299AC]">{centerCaption}</p>
            </div>
          </div>
          {active && selectedOperations && (
            <Link href={selectedOperations.href} className="mt-4 flex min-h-11 items-center justify-between gap-2 rounded-xl bg-flow-primary/10 px-3 py-2 text-sm font-semibold text-[#A2185C] hover:underline dark:text-[#FF74B1]">
              {selectedOperations.label(active.name)}
              <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          )}
          <ul className="mt-6 border-t border-[#E6E8EE] dark:border-[#353842]">
            {slices.map((slice, index) => {
              const pressed = selected === slice.id;
              return (
                <li key={slice.id} className="border-b border-[#E6E8EE] last:border-b-0 dark:border-[#353842]">
                  <button type="button" onClick={() => onSelect(slice.id)} aria-pressed={pressed} className="flex min-h-11 w-full items-start gap-3 py-3.5 text-left transition-opacity duration-200">
                    <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-3">
                        <span className={`min-w-0 whitespace-normal break-words text-[15px] leading-snug ${pressed ? "font-semibold text-[#111827] dark:text-[#F8F9FC]" : "text-[#1F2430] dark:text-[#F8F9FC]"}`}>{slice.name}</span>
                        <span className="shrink-0 whitespace-nowrap text-[15px] font-medium tabular-nums text-[#111827] dark:text-[#F8F9FC]">{money(slice.amountCents)}</span>
                      </span>
                      <span className="mt-1 block text-[13px] leading-snug text-[#6B7280] dark:text-[#9299AC]">{shareLabel(percents[index] ?? 0, slice.count)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
