"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { ChartPieIcon, PresentationChartLineIcon, WalletIcon } from "@heroicons/react/24/outline";
import { useLocale } from "@/contexts/LocaleContext";

interface NavItemProps {
  href: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
}

function NavItem({ href, icon, label, active }: NavItemProps) {
  return (
    <Link href={href} className="flex w-full flex-col items-center gap-1 text-center text-[11px] leading-none">
      <span className={active ? "text-flow-primary" : "text-gray-400 dark:text-gray-500"}>
        {icon}
      </span>
      <span
        className={
          active
            ? "font-semibold text-flow-primary"
            : "font-medium text-gray-400 dark:text-gray-500"
        }
      >
        {label}
      </span>
    </Link>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  const { t } = useLocale();
  const isAnalyticsActive = pathname === "/" || pathname === "/analytics";
  const [isScrolled, setIsScrolled] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const checkOverflow = () => {
      // Vérifier si le contenu dépasse la hauteur de l'écran
      const body = document.body;
      const html = document.documentElement;
      const hasVerticalScrollbar = body.scrollHeight > html.clientHeight;
      setHasOverflow(hasVerticalScrollbar);
    };

    const handleScroll = () => {
      const scrollY = window.scrollY || document.documentElement.scrollTop;
      setIsScrolled(scrollY > 50);
    };

    // Vérifier au chargement et au redimensionnement
    checkOverflow();
    window.addEventListener("resize", checkOverflow);
    window.addEventListener("scroll", handleScroll);
    
    // Re-vérifier après un court délai pour tenir compte du chargement dynamique
    const timeout = setTimeout(checkOverflow, 500);

    return () => {
      window.removeEventListener("resize", checkOverflow);
      window.removeEventListener("scroll", handleScroll);
      clearTimeout(timeout);
    };
  }, []);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 flex justify-center bg-white/80 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-md dark:bg-transparent lg:hidden">
      <div className="w-full max-w-md mx-auto px-5">
        <div className={`grid w-full grid-cols-3 items-start rounded-3xl border border-gray-200/80 bg-white/80 px-2 py-4 backdrop-blur-md transition-all duration-300 dark:border-white/10 dark:bg-[#12141A]/70 ${
          hasOverflow || isScrolled ? "shadow-lg" : "shadow-flowNav"
        }`}>
        <div className="flex min-w-0 justify-center">
          <NavItem
            href="/"
            icon={<ChartPieIcon className="h-6 w-6" />}
            label={t("analytics")}
            active={isAnalyticsActive}
          />
        </div>

        <div className="flex min-w-0 justify-center">
          <NavItem
            href="/charts"
            icon={<PresentationChartLineIcon className="h-6 w-6" />}
            label={t("charts")}
            active={pathname === "/charts"}
          />
        </div>

        <div className="flex min-w-0 justify-center">
          <NavItem
            href="/budget"
            icon={<WalletIcon className="h-6 w-6" />}
            label={t("budget")}
            active={pathname === "/budget" || pathname.startsWith("/budget/")}
          />
        </div>
        </div>
      </div>
    </nav>
  );
}

