"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Cog6ToothIcon } from "@heroicons/react/24/outline";
import { UserIcon } from "@heroicons/react/24/solid";
import { useAuth } from "@/hooks/useAuth";
import { isGuestUser } from "@/lib/guest/session";
import { useLocale } from "@/contexts/LocaleContext";
import { profileAvatar } from "@/lib/profileAvatar";
import { useDiscreet } from "@/hooks/useDiscreet";
import { Locale, MessageKey } from "@/lib/i18n/messages";
import { loadLatestImportAt, rememberedLatestImportAt } from "@/lib/supabase/transactions";
import { stageImport } from "@/lib/transactions/pendingImport";
import { OperationSearch } from "@/components/OperationSearch";

const PAGE_TITLE: Record<string, MessageKey> = {
  "/expenses": "scheduledExpenses",
  "/account": "myAccount",
  "/charts": "charts",
  "/assistant": "assistant",
  "/parameters": "parameters",
  "/budget": "budget",
  "/history": "history",
  "/calendar": "calendar",
  "/add-expense": "addScheduledExpense",
};

export function Header({ title, center, trailing, month, isCurrentMonth, onCurrentMonth }: {
  title?: string;
  center?: React.ReactNode;
  trailing?: React.ReactNode;
  month?: string;
  isCurrentMonth?: boolean;
  onCurrentMonth?: () => void;
}) {
  const { user } = useAuth();
  const { locale, t } = useLocale();
  const [syncedAt, setSyncedAt] = useState<string | null>(() => (user && !isGuestUser(user.id) ? rememberedLatestImportAt(user.id) : null));
  const { discreet, toggleDiscreet } = useDiscreet();
  const [accountMenu, setAccountMenu] = useState(false);
  const mobileAccountRef = useRef<HTMLDivElement>(null);
  const desktopAccountRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const router = useRouter();
  const importInput = useRef<HTMLInputElement>(null);
  const pageTitle = title ?? (pathname.startsWith("/budget/") ? t("budget") : PAGE_TITLE[pathname] ? t(PAGE_TITLE[pathname]) : "");
  const home = pathname === "/" && !title && !center;
  const syncLabel = syncedAt ? syncSentence(syncedAt, locale, t) : "";
  const syncShown = useSynthesisReady(home && Boolean(syncLabel));

  const demo = Boolean(user && isGuestUser(user.id));

  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--availo-header", demo ? "6.25rem" : "4rem");
  }, [demo]);

  useEffect(() => {
    setAccountMenu(false);
  }, [pathname]);

  useEffect(() => {
    if (!user || isGuestUser(user.id)) {
      setSyncedAt(null);
      return;
    }
    let cancelled = false;
    const known = rememberedLatestImportAt(user.id);
    if (known) setSyncedAt(known);
    loadLatestImportAt(user.id).then((value) => {
      if (!cancelled) setSyncedAt(value);
    }).catch(() => {
      if (!cancelled) setSyncedAt(null);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!accountMenu) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!mobileAccountRef.current?.contains(target) && !desktopAccountRef.current?.contains(target)) setAccountMenu(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountMenu(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [accountMenu]);

  const getProvider = () => {
    if (!user) return null;
    // Le provider peut être dans app_metadata ou déterminé par l'email
    const provider = user.app_metadata?.provider || 
                     (user.identities && user.identities[0]?.provider) ||
                     (user.email?.includes("@") ? "email" : null);
    return provider;
  };

  // Obtenir l'URL de la photo de profil
  const getAvatarUrl = () => {
    if (!user) return null;
    
    // Chercher dans user_metadata (méthode standard)
    if (user.user_metadata?.avatar_url) return user.user_metadata.avatar_url;
    if (user.user_metadata?.picture) return user.user_metadata.picture;
    if (user.user_metadata?.avatar) return user.user_metadata.avatar;
    
    // Chercher dans les identités (pour OAuth providers)
    if (user.identities && user.identities.length > 0) {
      for (const identity of user.identities) {
        if (identity.identity_data?.avatar_url) return identity.identity_data.avatar_url;
        if (identity.identity_data?.picture) return identity.identity_data.picture;
        if (identity.identity_data?.avatar) return identity.identity_data.avatar;
      }
    }
    
    return null;
  };

  // Initiales de l'utilisateur
  const getInitials = () => {
    if (user?.email) {
      return user.email.charAt(0).toUpperCase();
    }
    return "U";
  };

  // Obtenir la couleur de fond pour les initiales (basée sur la première lettre)
  const getInitialsColor = () => {
    const letter = getInitials();
    const colors = [
      "#FF2D8A", "#8A2BFF", "#316CFF", "#FFC04A", "#10B981",
      "#F59E0B", "#EF4444", "#6366F1", "#06B6D4", "#EC4899"
    ];
    const index = letter.charCodeAt(0) % colors.length;
    return colors[index];
  };

  const provider = getProvider();
  const avatarUrl = getAvatarUrl();
  const customAvatar = profileAvatar(user?.user_metadata.availo_avatar);
  const initialsColor = getInitialsColor();

  // Déterminer le style de bordure selon le provider
  const getBorderStyle = (): React.CSSProperties => {
    if (provider === "google") {
      // Bordure multi-couleur Google avec conic-gradient pour un cercle
      return {
        padding: "3px",
        background: "conic-gradient(from 0deg, #EA4335 0deg 90deg, #FBBC04 90deg 180deg, #34A853 180deg 270deg, #4285F4 270deg 360deg)",
        borderRadius: "50%",
      };
    } else if (provider === "facebook") {
      return {
        border: "3px solid #1877F2",
      };
    }
    return {}; // Pas de bordure pour email
  };

  // Classe pour le contenu interne
  const getInnerClassName = () => {
    return "w-full h-full rounded-full overflow-hidden" + (provider === "google" ? " bg-white" : "");
  };

  const renderAvatar = () => user ? (
    <button
      type="button"
      aria-expanded={accountMenu}
      aria-haspopup="menu"
      aria-label={t("myAccount")}
      onClick={() => {
        setAccountMenu((open) => !open);
      }}
      className={home ? "flex h-10 w-10 items-center justify-center rounded-full bg-[linear-gradient(145deg,#6C8CFF_0%,#8B6CFF_58%,#A78BFA_100%)] text-[15px] font-semibold text-white transition-opacity duration-200 hover:opacity-90" : "flex h-9 w-9 items-center justify-center rounded-full shadow-flowSoft hover:opacity-90 transition-opacity"}
      style={home || customAvatar || isGuestUser(user.id) ? undefined : getBorderStyle()}
      title={t("myAccount")}
    >
      {customAvatar ? (
        <span aria-hidden="true" className="grid size-full place-items-center rounded-full bg-violet-100 text-xl dark:bg-violet-500/25">{customAvatar.icon}</span>
      ) : home ? <span>{getInitials()}</span> : (
        <div className={isGuestUser(user.id) ? "h-full w-full" : getInnerClassName()}>
          {isGuestUser(user.id) ? (
            <div className="flex h-full w-full items-center justify-center rounded-full bg-[#6D4AFF] ring-2 ring-white dark:ring-[#C4B5FD]">
              <UserIcon className="h-5 w-5 text-white" />
            </div>
          ) : avatarUrl && (provider === "google" || provider === "facebook") ? (
            <img
              src={avatarUrl}
              alt={user.email || "User"}
              className="w-full h-full object-cover rounded-full"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div
              className="w-full h-full flex items-center justify-center rounded-full"
              style={{ backgroundColor: provider === "email" ? initialsColor : "transparent" }}
            >
              <span className="text-[10px] font-semibold" style={{ color: provider === "email" ? "white" : "#666" }}>
                {getInitials()}
              </span>
            </div>
          )}
        </div>
      )}
    </button>
  ) : (
    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 dark:bg-gray-700">
      <span className="text-[10px] font-semibold text-gray-500 dark:text-gray-300">U</span>
    </div>
  );

  return (
    <>
      {demo && (
        <div className="fixed top-0 right-0 left-0 z-[60] flex h-9 items-center justify-center bg-[#6D4AFF] px-4 text-sm font-medium text-white">
          {t("demoBanner")}
        </div>
      )}
      <header className={`fixed right-0 left-0 z-50 flex h-16 items-center bg-white/80 backdrop-blur-md dark:bg-transparent lg:left-60 ${demo ? "top-9" : "top-0"}`}>
      <div className="relative mx-auto flex h-10 w-full max-w-md items-center gap-2 px-4 lg:mx-0 lg:max-w-6xl">
        <div className="relative shrink-0 lg:hidden" ref={mobileAccountRef}>
          {renderAvatar()}
          {accountMenu && user && (
            <div role="menu" className="absolute left-0 top-full z-[70] mt-2 w-64 rounded-2xl border border-gray-200 bg-white p-2 shadow-lg dark:border-white/10 dark:bg-[#17191F]">
              <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2">
                <span className="text-sm font-medium text-gray-900 dark:text-white">{t("discreetMode")}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={discreet}
                  aria-label={t("discreetMode")}
                  onClick={toggleDiscreet}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${discreet ? "bg-flow-primary" : "bg-gray-300 dark:bg-white/20"}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${discreet ? "translate-x-6" : "translate-x-1"}`} />
                </button>
              </div>
              <Link href="/account" role="menuitem" onClick={() => setAccountMenu(false)} className="block rounded-xl px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-100 dark:text-white dark:hover:bg-white/10">
                {t("myAccount")}
              </Link>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {!home && (center ?? (pageTitle && (
            <h1 className={`truncate text-[17px] font-semibold tracking-tight text-gray-900 dark:text-white ${trailing
              ? "text-left"
              : "pointer-events-none absolute inset-x-27 top-1/2 -translate-y-1/2 text-center lg:inset-x-16"}`}>
              {pageTitle}
            </h1>
          )))}
        </div>
        {home && (month || syncLabel) && (
          <div className="pointer-events-none absolute inset-x-27 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 lg:inset-x-16">
            {month && (
              <div className="flex max-w-full items-center justify-center gap-2">
                <p
                  key={month}
                  aria-current={isCurrentMonth ? "date" : undefined}
                  className={`synthesis-month max-w-full truncate leading-4 ${isCurrentMonth ? "text-sm font-semibold tracking-tight text-gray-900 dark:text-white" : "text-xs font-medium tracking-wide text-gray-500 dark:text-[#9299AC]"}`}
                >
                  {month}
                </p>
                {!isCurrentMonth && onCurrentMonth && (
                  <button
                    type="button"
                    onClick={onCurrentMonth}
                    className="pointer-events-auto relative shrink-0 rounded-sm text-xs font-semibold text-[#A2185C] before:absolute before:inset-x-0 before:-inset-y-3 hover:underline dark:text-[#FF74B1]"
                  >
                    {t("currentMonth")}
                  </button>
                )}
              </div>
            )}
            {syncLabel && <SyncPill label={syncLabel} shown={syncShown} onClick={() => importInput.current?.click()} />}
            <input
              ref={importInput}
              type="file"
              accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              aria-label={t("importAction")}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                stageImport(file);
                if (pathname.startsWith("/transactions")) window.dispatchEvent(new Event("availo-import"));
                else router.push("/transactions");
              }}
            />
          </div>
        )}
        {trailing}
        {user && <OperationSearch inHistory={pathname === "/transactions"} />}
        {user && (
          <Link
            href="/parameters"
            aria-label={t("parameters")}
            aria-current={pathname === "/parameters" ? "page" : undefined}
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-gray-500 hover:text-gray-900 aria-[current=page]:text-flow-primary dark:text-[#A6ADBE] dark:hover:text-white lg:hidden"
            onClick={() => setAccountMenu(false)}
          >
            <Cog6ToothIcon aria-hidden="true" className="size-5" />
          </Link>
        )}
        <div className="relative hidden shrink-0 lg:block" ref={desktopAccountRef}>
          {renderAvatar()}
          {accountMenu && user && (
            <div role="menu" className="absolute right-0 top-full z-[70] mt-2 w-64 rounded-2xl border border-gray-200 bg-white p-2 shadow-lg dark:border-white/10 dark:bg-[#17191F]">
              <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2">
                <span className="text-sm font-medium text-gray-900 dark:text-white">{t("discreetMode")}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={discreet}
                  aria-label={t("discreetMode")}
                  onClick={toggleDiscreet}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${discreet ? "bg-flow-primary" : "bg-gray-300 dark:bg-white/20"}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${discreet ? "translate-x-6" : "translate-x-1"}`} />
                </button>
              </div>
              <Link href="/account" role="menuitem" onClick={() => setAccountMenu(false)} className="block rounded-xl px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-100 dark:text-white dark:hover:bg-white/10">
                {t("myAccount")}
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
    </>
  );
}

function syncSentence(iso: string, locale: Locale, t: (key: MessageKey, values?: Record<string, string | number>) => string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const now = new Date();
  const today = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  const time = locale === "fr"
    ? `${date.getHours()} h ${minutes}`
    : new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(date);
  if (today) return t("syncedAt", { time });
  return t("syncedOn", { date: locale === "fr" ? `${day}/${month}` : `${month}/${day}`, time });
}

function useSynthesisReady(active: boolean) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!active) {
      setReady(false);
      return;
    }
    let frame = 0;
    const wait = () => {
      if (document.querySelector("[data-availo-loading]")) {
        frame = requestAnimationFrame(wait);
        return;
      }
      frame = requestAnimationFrame(() => setReady(true));
    };
    wait();
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return ready;
}

function SyncPill({ label, shown, onClick }: { label: string; shown: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex max-w-full items-center gap-2 text-center text-[13px] font-medium leading-tight text-[#6B7280] transition duration-200 ease-out motion-reduce:transition-none dark:text-[#A6ADBE] ${shown ? "pointer-events-auto translate-y-0 opacity-100" : "pointer-events-none -translate-y-3 opacity-0"}`}
    >
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#34D399]" />
      <span className="line-clamp-2 min-w-0">{label}</span>
    </button>
  );
}

