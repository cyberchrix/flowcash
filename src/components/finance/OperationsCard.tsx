"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CategoryIcon } from "@/components/finance/categoryIcon";
import { UpcomingCharge } from "@/lib/finance/budget";

type PostedRow = {
  id: string;
  name: string;
  dateLabel: string;
  amountCents: number;
  iconName: string;
  color: string;
};

export function OperationsCard({
  title,
  seeAll,
  postedLabel,
  upcomingLabel,
  emptyPosted,
  emptyUpcoming,
  clearFilterLabel,
  filterLabel,
  tab,
  onTab,
  posted,
  upcoming,
  postedHref,
  upcomingHref,
  money,
  onClearFilter,
  onEditPosted,
  onMorePosted,
}: {
  title: string;
  seeAll: string;
  postedLabel: string;
  upcomingLabel: string;
  emptyPosted: string;
  emptyUpcoming: string;
  clearFilterLabel: string;
  filterLabel: string | null;
  tab: "posted" | "upcoming";
  onTab: (tab: "posted" | "upcoming") => void;
  posted: PostedRow[];
  upcoming: (UpcomingCharge & { iconName: string; color: string })[];
  postedHref?: string;
  upcomingHref: string;
  money: (cents: number) => string;
  onClearFilter: () => void;
  onEditPosted?: (id: string) => void;
  onMorePosted?: () => void;
}) {
  const loadMoreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (tab !== "posted" || !sentinel || !onMorePosted) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      onMorePosted();
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [tab, onMorePosted, posted.length]);

  const seeAllHref = tab === "posted" ? postedHref : upcomingHref;
  const PostedRowElement = onEditPosted ? "button" : "div";
  const signed = (cents: number) => {
    const text = money(Math.abs(cents));
    if (cents > 0) return `+${text}`;
    if (cents < 0) return `−${text}`;
    return text;
  };
  return (
    <section className="rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]">
      <h2 className="text-[17px] font-semibold leading-snug tracking-tight text-gray-900 dark:text-white">{title}</h2>
      <div role="tablist" className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-gray-100 p-1 dark:bg-[#12141A]" onPointerDown={(event) => event.stopPropagation()}>
        {([
          ["posted", postedLabel],
          ["upcoming", upcomingLabel],
        ] as const).map(([id, label]) => {
          const selected = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onTab(id)}
              className={`rounded-full px-2 py-2 text-center text-[13px] leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-primary dark:focus-visible:outline-white/70 ${selected ? "bg-white font-semibold text-gray-900 shadow-sm dark:bg-[#3A4150] dark:text-white" : "text-gray-600 dark:text-gray-400"}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      {filterLabel && tab === "posted" && (
        <div className="mt-3 flex items-center justify-between gap-3 text-xs text-gray-400">
          <span className="min-w-0 truncate">{filterLabel}</span>
          <button type="button" onClick={onClearFilter} className="shrink-0 text-flow-primary">{clearFilterLabel}</button>
        </div>
      )}
      <div className="mt-2">
        {tab === "posted" && posted.map((row, index) => (
          <PostedRowElement
            key={row.id}
            type={onEditPosted ? "button" : undefined}
            aria-haspopup={onEditPosted ? "dialog" : undefined}
            onClick={onEditPosted ? () => onEditPosted(row.id) : undefined}
            className={`flex w-full items-center gap-3 py-2.5 text-left ${index > 0 ? "border-t border-gray-200 dark:border-white/10" : ""}`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: row.color }}>
              <CategoryIcon name={row.iconName} className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{row.name}</span>
              <span className="block text-xs text-gray-500">{row.dateLabel}</span>
            </span>
            <span className={`shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums ${row.amountCents < 0 ? "text-[#FF8A9B]" : "text-[#34D399]"}`}>{signed(row.amountCents)}</span>
          </PostedRowElement>
        ))}
        {tab === "posted" && posted.length === 0 && <p className="py-3 text-sm text-gray-500">{emptyPosted}</p>}
        {tab === "upcoming" && upcoming.map((row, index) => (
          <div key={`${row.due}-${row.label}-${row.amountCents}`} className={`flex items-center gap-3 py-2.5 ${index > 0 ? "border-t border-gray-200 dark:border-white/10" : ""}`}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: row.color }}>
              <CategoryIcon name={row.iconName} className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">{row.label}</span>
              <span className="block text-xs text-gray-500">{row.due}</span>
            </span>
            <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-[#FF8A9B]">−{money(row.amountCents)}</span>
          </div>
        ))}
        {tab === "upcoming" && upcoming.length === 0 && <p className="py-3 text-sm text-gray-500">{emptyUpcoming}</p>}
      </div>
      {tab === "posted" && onMorePosted && <div ref={loadMoreRef} className="h-px" aria-hidden="true" />}
      {seeAllHref && (
        <Link
          href={seeAllHref}
          className="inline-flex min-h-11 items-center text-sm font-medium text-flow-primary hover:underline"
        >
          {seeAll}
        </Link>
      )}
    </section>
  );
}
