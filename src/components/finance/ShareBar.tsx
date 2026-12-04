"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

function scrollParent(node: HTMLElement) {
  let parent = node.parentElement;
  while (parent) {
    const overflow = getComputedStyle(parent).overflowY;
    if (overflow === "auto" || overflow === "scroll") return parent;
    parent = parent.parentElement;
  }
  return null;
}

export function useGrowsOnScroll(nodeRef: { current: HTMLElement | null }, replayKey: number) {
  const [grown, setGrown] = useState(false);

  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setGrown(true);
      return;
    }

    let frame = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        cancelAnimationFrame(frame);
        if (!entry.isIntersecting) {
          setGrown(false);
          return;
        }
        frame = requestAnimationFrame(() => setGrown(true));
      },
      { root: scrollParent(node), threshold: 0.45 },
    );
    observer.observe(node);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [nodeRef, replayKey]);

  return grown;
}

export function ShareBar({ share, color, delay = 0 }: { share: number; color: string; delay?: number }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const grown = useGrowsOnScroll(trackRef, share);

  return (
    <div ref={trackRef} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
      <div
        className="h-full origin-left rounded-full"
        style={{
          width: `${share}%`,
          backgroundColor: color,
          transform: grown ? "scaleX(1)" : "scaleX(0)",
          transition: grown ? `transform 800ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms` : "none",
        }}
      />
    </div>
  );
}

export function CategoryRing({ share, color, delay = 0, children }: { share: number; color: string; delay?: number; children: ReactNode }) {
  const ringRef = useRef<HTMLDivElement>(null);
  const grown = useGrowsOnScroll(ringRef, share);
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const shown = Math.max(0, Math.min(share, 100));

  return (
    <div ref={ringRef} className="relative mx-auto h-[92px] w-[92px]">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="8" className="stroke-gray-200 dark:stroke-white/10" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={grown ? circumference * (1 - shown / 100) : circumference}
          style={{ transition: grown ? `stroke-dashoffset 900ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms` : "none" }}
        />
      </svg>
      <div
        className="absolute inset-0 flex items-center justify-center [&_svg]:block"
        style={{
          color,
          opacity: grown ? 1 : 0,
          transform: grown ? "scale(1)" : "scale(0.7)",
          transition: grown ? `transform 500ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms, opacity 500ms ease ${delay}ms` : "none",
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function ColumnBar({ height, color, delay = 0, title }: { height: number; color: string; delay?: number; title?: string }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const grown = useGrowsOnScroll(trackRef, height);

  return (
    <div ref={trackRef} className="flex h-24 w-full items-end">
      <div
        className="w-full origin-bottom rounded-t-md"
        title={title}
        style={{
          height: `${height}%`,
          backgroundColor: color,
          transform: grown ? "scaleY(1)" : "scaleY(0)",
          transition: grown ? `transform 800ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms` : "none",
        }}
      />
    </div>
  );
}
