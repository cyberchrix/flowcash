"use client";

import type { RefObject } from "react";
import { ArrowUpIcon } from "@heroicons/react/24/outline";
import { useLocale } from "@/contexts/LocaleContext";

export const SCROLL_TOP_THRESHOLD = 240;

export function ScrollTopButton({ targetRef, beforeScroll }: {
  targetRef: RefObject<HTMLElement | null>;
  beforeScroll?: () => void;
}) {
  const { t } = useLocale();
  const label = t("scrollToTop");

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        const target = targetRef.current;
        if (!target) return;
        beforeScroll?.();
        target.focus({ preventScroll: true });
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollTo({ top: 0, behavior: reducedMotion ? "instant" : "smooth" });
      }}
      className="absolute bottom-[calc(6.75rem+env(safe-area-inset-bottom))] left-6 z-30 grid size-11 place-items-center rounded-full border border-gray-200 bg-white text-gray-800 shadow-md hover:text-flow-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-primary motion-safe:animate-[scroll-top-in_180ms_ease-out_both] dark:border-white/10 dark:bg-[#262A35] dark:text-white dark:hover:text-[#C4B5FD] lg:bottom-8"
    >
      <ArrowUpIcon aria-hidden="true" className="size-5" />
    </button>
  );
}
