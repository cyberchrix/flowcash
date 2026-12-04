"use client";

import { useRef } from "react";
import { useGrowsOnScroll } from "@/components/finance/ShareBar";

export type SavingsPoint = { month: string; cents: number; partial: boolean };

export function SavingsChart({ points, labels }: { points: SavingsPoint[]; labels: string[] }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const grown = useGrowsOnScroll(frameRef, points.reduce((sum, point) => sum + point.cents, 0));
  const width = 280;
  const height = 112;
  const padX = 6;
  const padY = 10;
  const plotH = height - padY * 2;
  const zeroY = padY + plotH / 2;
  const max = Math.max(...points.map((point) => Math.abs(point.cents)), 1);
  const slot = points.length > 0 ? (width - padX * 2) / points.length : width;
  const barWidth = Math.min(12, slot * 0.42);
  const coords = points.map((point, index) => {
    const x = padX + slot * index + slot / 2;
    const reach = (Math.abs(point.cents) / max) * (plotH / 2 - 2);
    return { ...point, x, reach, tipY: point.cents >= 0 ? zeroY - reach : zeroY + reach };
  });
  let length = 0;
  for (let index = 1; index < coords.length; index += 1) {
    length += Math.hypot(coords[index].x - coords[index - 1].x, coords[index].tipY - coords[index - 1].tipY);
  }
  const line = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.tipY}`).join(" ");

  return (
    <div ref={frameRef} className="min-w-0 flex-1">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-28 w-full text-[#1B2559] dark:text-[#E8EAF2] lg:h-40" role="img">
        <line x1={padX} x2={width - padX} y1={zeroY} y2={zeroY} className="stroke-gray-200 dark:stroke-white/15" strokeWidth="1" />
        {coords.map((point, index) => {
          if (point.reach <= 0) return null;
          const positive = point.cents > 0;
          return (
            <rect
              key={point.month}
              x={point.x - barWidth / 2}
              y={positive ? point.tipY : zeroY}
              width={barWidth}
              height={point.reach}
              rx="2"
              fill={positive ? "#34D399" : "#F87171"}
              opacity={point.partial ? 0.35 : 1}
              style={{
                transformBox: "fill-box",
                transformOrigin: positive ? "bottom" : "top",
                transform: grown ? "scaleY(1)" : "scaleY(0)",
                transition: grown ? `transform 800ms cubic-bezier(0.22, 1, 0.36, 1) ${index * 60}ms` : "none",
              }}
            />
          );
        })}
        {coords.length > 1 && (
          <path
            d={line}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
            strokeLinecap="round"
            style={{
              strokeDasharray: length,
              strokeDashoffset: grown ? 0 : length,
              transition: grown ? "stroke-dashoffset 900ms cubic-bezier(0.22, 1, 0.36, 1) 120ms" : "none",
            }}
          />
        )}
        {coords.map((point, index) => (
          <circle
            key={`${point.month}-dot`}
            cx={point.x}
            cy={point.tipY}
            r="3.2"
            fill="currentColor"
            style={{
              opacity: grown ? 1 : 0,
              transition: grown ? `opacity 300ms ease ${180 + index * 60}ms` : "none",
            }}
          />
        ))}
      </svg>
      <div className="mt-1 flex">
        {labels.map((label, index) => (
          <span key={points[index]?.month ?? label} className="flex-1 truncate text-center text-[10px] text-gray-400">{label}</span>
        ))}
      </div>
    </div>
  );
}
