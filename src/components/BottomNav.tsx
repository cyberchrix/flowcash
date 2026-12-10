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
const tabAnimationMs = 300;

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
    // Let the active tab finish expanding before Next.js starts the route transition.
    const timer = window.setTimeout(() => router.push(destination), tabAnimationMs + 20);
    return () => window.clearTimeout(timer);
  }, [destination, router]);

  if (pendingTab && pendingTab.from !== pathname) setPendingTab(null);

  if (!user || needsBankSetup(user) || (!routesWithBottomNav.has(pathname) && !pathname.startsWith("/budget/"))) return null;

  return (
    <nav
      aria-label={t("bottomNavigation")}
      className="fixed inset-x-0 bottom-2 z-50 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 lg:hidden"
      style={{ "--tab-duration": `${tabAnimationMs}ms` } as CSSProperties}
    >
      <div className="flex w-full max-w-[26.5rem] gap-1 rounded-[1.75rem] border border-gray-200/80 bg-white/90 p-1.5 shadow-flowNav backdrop-blur-md dark:border-white/10 dark:bg-[#17191F]/90">
        {tabs.map(({ href, label, Icon }) => {
          const current = pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
          const active = destination ? destination === href : current;
          const title = t(label);
          return (
            <Link
              key={href}
              href={href}
              aria-label={title}
              aria-current={current ? "page" : undefined}
              onNavigate={(event) => {
                if (href === pathname || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                  setPendingTab(null);
                  return;
                }
                event.preventDefault();
                if (destination !== href) setPendingTab({ from: pathname, href });
              }}
              className={`relative flex min-h-12 min-w-0 basis-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-flow-primary motion-safe:transition-[flex-grow,color] motion-safe:duration-[var(--tab-duration)] motion-safe:ease-[cubic-bezier(0.2,0.8,0.2,1)] ${active
                ? "grow-2 text-flow-primary"
                : "grow text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"}`}
            >
              <span aria-hidden="true" className={`absolute inset-0 rounded-full bg-flow-primary/10 motion-safe:transition-opacity motion-safe:duration-[var(--tab-duration)] dark:bg-flow-primary/15 ${active ? "opacity-100" : "opacity-0"}`} />
              <Icon aria-hidden="true" className="relative size-5 shrink-0" />
              <span
                aria-hidden="true"
                className={`relative grid min-w-0 overflow-hidden whitespace-nowrap text-xs font-semibold motion-safe:transition-[grid-template-columns,opacity,margin-left] motion-safe:duration-[var(--tab-duration)] motion-safe:ease-[cubic-bezier(0.2,0.8,0.2,1)] ${active
                  ? "ml-2 grid-cols-[1fr] opacity-100"
                  : "grid-cols-[0fr] opacity-0"}`}
              >
                <span className="min-w-0 truncate">{title}</span>
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
