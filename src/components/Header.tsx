"use client";

import { useLayoutEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserIcon } from "@heroicons/react/24/solid";
import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";
import { useAuth } from "@/hooks/useAuth";
import { isGuestUser } from "@/lib/guest/session";
import { useLocale } from "@/contexts/LocaleContext";
import { useDiscreet } from "@/hooks/useDiscreet";
import { MessageKey } from "@/lib/i18n/messages";

const PAGE_TITLE: Record<string, MessageKey> = {
  "/expenses": "expenses",
  "/account": "myAccount",
  "/parameters": "parameters",
  "/budget": "budget",
  "/history": "history",
  "/calendar": "calendar",
  "/add-expense": "addExpense",
};

export function Header({ title, center, trailing }: { title?: string; center?: React.ReactNode; trailing?: React.ReactNode }) {
  const { user } = useAuth();
  const { t } = useLocale();
  const { discreet, toggleDiscreet } = useDiscreet();
  const pathname = usePathname();
  const pageTitle = title ?? (pathname.startsWith("/budget/") ? t("budget") : PAGE_TITLE[pathname] ? t(PAGE_TITLE[pathname]) : "");

  const demo = Boolean(user && isGuestUser(user.id));

  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--availo-header", demo ? "6.25rem" : "4rem");
  }, [demo]);

  const goHome = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== "/analytics" && pathname !== "/") return;
    event.preventDefault();
    document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Obtenir le provider d'authentification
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

  const avatar = user ? (
    <Link
      href="/account"
      className="flex h-9 w-9 items-center justify-center rounded-full shadow-flowSoft hover:opacity-90 transition-opacity"
      style={isGuestUser(user.id) ? undefined : getBorderStyle()}
      title={t("myAccount")}
    >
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
    </Link>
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
      <header className={`fixed right-0 left-0 z-50 bg-white/80 py-2 pt-3 backdrop-blur-md dark:bg-transparent lg:left-60 ${demo ? "top-9" : "top-0"}`}>
      <div className="mx-auto flex w-full max-w-md items-center gap-2 px-4 lg:mx-0 lg:max-w-6xl">
        <Link href="/" onClick={goHome} className="shrink-0 hover:opacity-90 transition-opacity lg:hidden" title={t("analytics")}>
          <Image src="/availo-icon.png" alt="Availo" width={32} height={32} priority />
        </Link>
        <div className="min-w-0 flex-1">
          {center ?? (pageTitle ? <h1 className={`truncate text-[17px] font-semibold tracking-tight text-gray-900 dark:text-white ${trailing ? "text-left" : "text-center"}`}>{pageTitle}</h1> : null)}
        </div>
        {trailing}
        {user ? (
          <button
            type="button"
            aria-pressed={discreet}
            aria-label={t(discreet ? "showAmounts" : "hideAmounts")}
            onClick={toggleDiscreet}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-700 hover:bg-black/5 dark:text-gray-200 dark:hover:bg-white/10"
          >
            {discreet ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
          </button>
        ) : null}
        <div className="shrink-0">{avatar}</div>
      </div>
    </header>
    </>
  );
}

