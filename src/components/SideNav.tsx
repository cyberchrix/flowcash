"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BanknotesIcon, ChartBarIcon, ChartPieIcon, Cog6ToothIcon, PresentationChartLineIcon, WalletIcon } from "@heroicons/react/24/outline";
import { useAuth } from "@/hooks/useAuth";
import { isGuestUser } from "@/lib/guest/session";
import { useLocale } from "@/contexts/LocaleContext";

const ITEMS = [
  { href: "/", key: "analytics", icon: ChartPieIcon },
  { href: "/transactions", key: "transactions", icon: BanknotesIcon },
  { href: "/charts", key: "charts", icon: PresentationChartLineIcon },
  { href: "/budget", key: "budget", icon: WalletIcon },
  { href: "/expenses", key: "scheduledExpenses", icon: ChartBarIcon },
  { href: "/parameters", key: "parameters", icon: Cog6ToothIcon },
] as const;

export function SideNav() {
  const pathname = usePathname();
  const { t } = useLocale();
  const { user } = useAuth();
  const demo = Boolean(user && isGuestUser(user.id));
  if (pathname === "/auth" || pathname === "/onboarding") return null;

  return (
    <aside className={`fixed bottom-0 left-0 z-40 hidden w-60 flex-col border-r border-gray-200 bg-[#F5F7FA] px-4 py-5 dark:border-white/10 dark:bg-[#191A1F] lg:flex ${demo ? "top-9" : "top-0"}`}>
      <Link href="/" className="flex items-center gap-2 px-2">
        <img src="/availo-mark.svg" alt="Availo" className="h-6 w-auto" />
        <span className="text-base font-semibold tracking-tight text-gray-900 dark:text-white">Availo</span>
      </Link>
      <nav className="mt-8 flex flex-col gap-1">
        {ITEMS.map((item) => {
          const active = item.href === "/" ? pathname === "/" || pathname === "/analytics" : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium ${active ? "bg-white text-flow-primary shadow-sm dark:bg-white/10" : "text-gray-600 hover:bg-white/70 dark:text-gray-300 dark:hover:bg-white/5"}`}
            >
              <Icon className="h-5 w-5" />
              {t(item.key)}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
