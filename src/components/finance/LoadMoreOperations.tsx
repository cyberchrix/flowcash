"use client";

import { useEffect, useRef } from "react";

export function LoadMoreOperations({ onLoad }: { onLoad: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sentinel = ref.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      onLoad();
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [onLoad]);

  return <div ref={ref} className="h-px" aria-hidden="true" />;
}
