"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { ChartPieIcon, PresentationChartLineIcon, WalletIcon } from "@heroicons/react/24/outline";
import { useLocale } from "@/contexts/LocaleContext";
import { useAuth } from "@/hooks/useAuth";
import { needsBankSetup } from "@/lib/bankSetup";

const tabs = [
  { href: "/", label: "analytics", Icon: ChartPieIcon },
  { href: "/charts", label: "charts", Icon: PresentationChartLineIcon },
  { href: "/budget", label: "budget", Icon: WalletIcon },
] as const;
const tabAnimationMs = 260;
// The active tab takes half the track, the other two a quarter each.
const tabCenters = [
  [25, 62.5, 87.5],
  [12.5, 50, 87.5],
  [12.5, 37.5, 75],
] as const;
const equalCenters = [100 / 6, 50, 500 / 6];
const slideTransition = "motion-safe:transition-[transform,opacity] motion-safe:duration-[var(--tab-duration)] motion-safe:ease-[cubic-bezier(0.25,0.75,0.25,1)]";

const routesWithBottomNav = new Set([
  "/", "/charts", "/budget", "/transactions", "/expenses", "/account",
  "/calendar", "/add-expense", "/parameters", "/history",
]);

export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLocale();
  const [pendingTab, setPendingTab] = useState<{ from: string; href: string } | null>(null);
  const destination = pendingTab?.from === pathname ? pendingTab.href : null;

  useEffect(() => {
    if (!destination) return;
    // Let the highlight reach its destination before Next.js starts the route transition.
    const timer = window.setTimeout(() => router.push(destination), tabAnimationMs + 20);
    return () => window.clearTimeout(timer);
  }, [destination, router]);

  if (pendingTab && pendingTab.from !== pathname) setPendingTab(null);

  if (!user || needsBankSetup(user) || (!routesWithBottomNav.has(pathname) && !pathname.startsWith("/budget/"))) return null;

  const currentIndex = tabs.findIndex(({ href }) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)));
  const activeIndex = destination ? tabs.findIndex(({ href }) => href === destination) : currentIndex;
  const centers = tabCenters[activeIndex] ?? equalCenters;

  return (
    <nav
      aria-label={t("bottomNavigation")}
      className="fixed inset-x-0 bottom-2 z-50 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 lg:hidden"
      style={{ "--tab-duration": `${tabAnimationMs}ms` } as CSSProperties}
    >
      <div className="w-full max-w-[26.5rem] rounded-[1.75rem] border border-gray-200/80 bg-white/90 p-1.5 shadow-flowNav backdrop-blur-md dark:border-white/10 dark:bg-[#17191F]/90">
        <div className="relative isolate flex min-h-12">
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-full bg-flow-primary/10 dark:bg-flow-primary/15 ${slideTransition} ${activeIndex < 0 ? "opacity-0" : ""}`}
            style={{ transform: `translate3d(${Math.max(activeIndex, 0) * 50}%, 0, 0)` }}
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-clip">
            {tabs.map(({ href, label, Icon }, index) => {
              const active = index === activeIndex;
              const title = t(label);
              return (
                <div
                  key={href}
                  className={`absolute inset-0 ${slideTransition}`}
                  style={{ transform: `translate3d(${centers[index]}%, 0, 0)` }}
                >
                  <span className={`absolute inset-y-0 left-0 flex -translate-x-1/2 items-center text-gray-500 dark:text-gray-400 ${slideTransition} ${active ? "opacity-0" : "opacity-100"}`}>
                    <Icon className="size-5 shrink-0" />
                  </span>
                  <span className={`absolute inset-y-0 left-0 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap text-xs font-semibold text-flow-primary ${slideTransition} ${active ? "opacity-100" : "opacity-0"}`}>
                    <Icon className="size-5 shrink-0" />
                    {title}
                  </span>
                </div>
              );
            })}
          </div>
          {tabs.map(({ href, label }, index) => (
            <Link
              key={href}
              href={href}
              aria-label={t(label)}
              aria-current={index === currentIndex ? "page" : undefined}
              onNavigate={(event) => {
                if (href === pathname || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                  setPendingTab(null);
                  return;
                }
                event.preventDefault();
                if (destination !== href) setPendingTab({ from: pathname, href });
              }}
              className={`relative min-w-0 basis-0 rounded-full focus-visible:outline-2 focus-visible:outline-flow-primary ${index === activeIndex ? "grow-2" : "grow"}`}
            />
          ))}
        </div>
      </div>
    </nav>
  );
}
