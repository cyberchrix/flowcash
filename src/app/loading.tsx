"use client";

import { usePathname } from "next/navigation";
import { PageLoadingScreen } from "@/components/LoadingScreen";
import { BudgetSkeleton, ChartsSkeleton, HistorySkeleton, SearchSkeleton, SettingsSkeleton, SynthesisSkeleton } from "@/components/finance/FinanceSkeleton";

export default function Loading() {
  const pathname = usePathname();
  if (pathname === "/") return <SynthesisSkeleton />;
  if (pathname === "/charts") return <ChartsSkeleton />;
  if (pathname === "/budget") return <BudgetSkeleton />;
  if (pathname === "/transactions") return <HistorySkeleton />;
  if (pathname === "/search") return <SearchSkeleton />;
  if (pathname === "/parameters") return <SettingsSkeleton />;
  return <PageLoadingScreen />;
}
