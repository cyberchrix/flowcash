"use client";

import { useEffect, useRef, useState } from "react";

function scrollParent(node: HTMLElement) {
  let parent = node.parentElement;
  while (parent) {
    const overflow = getComputedStyle(parent).overflowY;
    if (overflow === "auto" || overflow === "scroll") return parent;
    parent = parent.parentElement;
  }
  return null;
}

function useGrowsOnScroll(nodeRef: { current: HTMLElement | null }, replayKey: number) {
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
