"use client";

import Image from "next/image";
import Link from "next/link";
import { UserIcon } from "@heroicons/react/24/solid";
import { useAuth } from "@/hooks/useAuth";
import { isGuestUser } from "@/lib/guest/session";
import { useLocale } from "@/contexts/LocaleContext";

export function Header({ center }: { center?: React.ReactNode }) {
  const { user } = useAuth();
  const { t } = useLocale();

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
    <header className={`fixed top-0 left-0 right-0 z-50 py-2 pt-3 backdrop-blur-md bg-white/80 dark:bg-transparent ${center ? "" : "flex items-center justify-center"}`}>
      {center ? (
        <div className="mx-auto flex w-full max-w-md items-center gap-2 px-4">
          <Link href="/analytics" className="shrink-0 hover:opacity-90 transition-opacity" title="Analytics">
            <Image src="/availo-icon.png" alt="Availo" width={32} height={32} priority />
          </Link>
          <div className="min-w-0 flex-1">{center}</div>
          <div className="shrink-0">{avatar}</div>
        </div>
      ) : (
        <>
          <Link href="/analytics" className="hover:opacity-90 transition-opacity" title="Analytics">
            <Image src="/availo-icon.png" alt="Availo Icon" width={40} height={40} priority />
          </Link>
          <div className="absolute right-4">{avatar}</div>
        </>
      )}
    </header>
  );
}

