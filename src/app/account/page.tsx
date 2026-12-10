"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { LoadingScreen } from "@/components/LoadingScreen";
import { BottomNav } from "@/components/BottomNav";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/lib/supabase";
import { GUEST_USER_ID, leaveGuest } from "@/lib/guest/session";
import { useLocale } from "@/contexts/LocaleContext";
import { ArrowRightOnRectangleIcon, TrashIcon, UserIcon } from "@heroicons/react/24/outline";
import { DemoLink } from "@/components/DemoLink";
import { profileAvatar, profileAvatars } from "@/lib/profileAvatar";

// Force dynamic rendering
export const dynamic = 'force-dynamic';

export default function AccountPage() {
  const { user, loading: authLoading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  // Rediriger vers /auth si l'utilisateur n'est pas connecté
  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/auth");
    }
  }, [user, authLoading, router]);

  const handleLogout = async () => {
    leaveGuest();
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error("Error logging out:", err);
    }
    window.location.assign("/auth");
  };

  const handleDeleteAccount = async () => {
    if (!user || deletingAccount) return;
    const confirmWord = t("deleteConfirmWord");
    if (deleteConfirmText !== confirmWord) {
      setError(t("typeDeleteError", { word: confirmWord }));
      return;
    }

    setDeletingAccount(true);
    setError(null);

    try {
      const response = await fetch("/api/user/delete", {
        method: "DELETE",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ accountId: user.id, confirmation: deleteConfirmText }),
      });
      if (!response.ok) {
        setError(t(response.status === 401 || response.status === 409 ? "deleteAccountReconnect" : "deleteAccountError"));
        setDeletingAccount(false);
        return;
      }
    } catch {
      setError(t("deleteAccountError"));
      setDeletingAccount(false);
      return;
    }

    try {
      for (const storage of [window.localStorage, window.sessionStorage]) {
        for (const key of Object.keys(storage)) {
          if (key.startsWith("availo.") && key.split(".").includes(user.id)) storage.removeItem(key);
        }
      }
    } catch {
      // Storage can be disabled. The server has already deleted the account.
    }
    window.location.replace("/auth");
  };

  if (authLoading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return null; // Redirection en cours
  }

  const confirmWord = t("deleteConfirmWord");
  const currentAvatar = profileAvatar(user.user_metadata.availo_avatar);
  const saveAvatar = async (id: string | null) => {
    setSavingAvatar(true);
    setAvatarError(false);
    try {
      const { error } = await supabase.auth.updateUser({ data: { availo_avatar: id } });
      if (error) setAvatarError(true);
    } catch {
      setAvatarError(true);
    } finally {
      setSavingAvatar(false);
    }
  };

  return (
    <>
      <div id="page-top-anchor" className="absolute top-0 left-0 w-1 h-1 opacity-0 pointer-events-none" aria-hidden="true" />
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-flowBg px-5 dark:bg-transparent lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none">
      <Header />

      <main className="min-h-0 flex-1 space-y-6 overflow-y-auto pt-[var(--availo-header)] pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:pb-4">
        {/* Section Informations du compte */}
        {user.id !== GUEST_USER_ID && (
          <fieldset disabled={savingAvatar} aria-busy={savingAvatar} className="rounded-[28px] border border-gray-200 bg-white px-6 py-5 dark:border-transparent dark:bg-white/2">
            <legend className="sr-only">{t("profileAvatar")}</legend>
            <h2 className="mb-3 text-sm font-semibold text-gray-900 dark:text-white">{t("profileAvatar")}</h2>
            <div className="flex flex-wrap gap-2">
              {[{ id: null, icon: null, label: "avatarDefault" as const }, ...profileAvatars].map(({ id, icon, label }) => {
                const selected = (currentAvatar?.id ?? null) === id;
                return (
                  <button
                    key={label}
                    type="button"
                    aria-label={t(label)}
                    aria-pressed={selected}
                    title={t(label)}
                    onClick={() => { if (!selected) void saveAvatar(id); }}
                    className={`grid size-12 place-items-center rounded-full text-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-primary disabled:opacity-60 ${selected ? "bg-violet-100 ring-2 ring-flow-primary dark:bg-violet-500/30" : "bg-gray-100 hover:bg-violet-100 dark:bg-white/10 dark:hover:bg-violet-500/20"}`}
                  >
                    {icon ? <span aria-hidden="true">{icon}</span> : <UserIcon aria-hidden="true" className="size-5 text-gray-600 dark:text-gray-300" />}
                  </button>
                );
              })}
            </div>
            {avatarError && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{t("profileAvatarSaveError")}</p>}
          </fieldset>
        )}

        <div
          className="rounded-[28px] bg-white dark:bg-white/2 border border-gray-200 dark:border-transparent px-6 py-5"
          style={{
            boxShadow: "0 1px 2px 0 rgba(0, 0, 0, 0.05)",
          }}
        >
          <h1 className="text-xs font-semibold text-gray-900 dark:text-white/50 uppercase mb-2">
            {t("myAccount")}
          </h1>
          <p className="text-sm text-flowTextMuted mb-6">
            {t("manageAccount")}
          </p>

          {/* Informations utilisateur */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">
                {t("emailLabel")}
              </label>
              <div className="text-sm font-medium text-gray-900 dark:text-white">
                {user.email}
              </div>
            </div>

            {user.id === GUEST_USER_ID ? (
              <p className="text-sm text-gray-600 dark:text-gray-300">
                {t("guestAccountNote")}
              </p>
            ) : (
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">
                {t("identifier")}
              </label>
              <div className="text-xs font-mono text-gray-600 dark:text-gray-400 break-all">
                {user.id}
              </div>
            </div>
            )}
          </div>
        </div>

        <div
          className="rounded-[28px] bg-white dark:bg-white/2 border border-gray-200 dark:border-transparent px-6 py-5"
          style={{ boxShadow: "0 1px 2px 0 rgba(0, 0, 0, 0.05)" }}
        >
          <DemoLink title={t("demoLink")} hint={t("demoLinkHint")} copyLabel={t("copyLink")} copiedLabel={t("linkCopied")} />
        </div>

        {/* Section Déconnexion */}
        <div
          className="rounded-[28px] bg-white dark:bg-white/2 border border-gray-200 dark:border-transparent px-6 py-5"
          style={{
            boxShadow: "0 1px 2px 0 rgba(0, 0, 0, 0.05)",
          }}
        >
          <h2 className="text-xs font-semibold text-gray-900 dark:text-white/50 uppercase mb-2">
            {t("signOutTitle")}
          </h2>
          <p className="text-sm text-gray-600 mb-4">
            {user.id === GUEST_USER_ID ? t("guestSignOutHint") : t("signOutHint")}
          </p>

          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-transparent px-4 py-3 text-sm font-medium text-gray-700 dark:text-white hover:bg-gray-50 dark:hover:bg-white/10 transition-colors"
          >
            <ArrowRightOnRectangleIcon className="h-5 w-5" />
            {t("signOut")}
          </button>
        </div>

        {user.id !== GUEST_USER_ID && (
        <div
          className="rounded-[28px] border border-red-200 bg-white px-6 py-5 dark:border-red-400/30 dark:bg-white/2"
          style={{
            boxShadow: "0 1px 2px 0 rgba(0, 0, 0, 0.05)",
          }}
        >
          <h2 className="mb-2 text-xs font-semibold uppercase text-red-600 dark:text-red-300">
            {t("dangerZone")}
          </h2>
          <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
            {t("deleteAccountWarning")}
          </p>

          {error && (
            <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/30 dark:bg-red-950/30 dark:text-red-200">
              {error}
            </div>
          )}

          {!showDeleteAccount ? (
            <button
              onClick={() => setShowDeleteAccount(true)}
              className="w-full flex items-center justify-center gap-2 rounded-lg border-2 border-red-500 dark:border-red-600 bg-white dark:bg-transparent px-4 py-3 text-sm font-medium text-red-600 dark:text-white hover:bg-red-50 dark:hover:bg-white/10 transition-colors"
            >
              <TrashIcon className="h-5 w-5" />
              {t("deleteAccount")}
            </button>
          ) : (
            <form className="space-y-4" onSubmit={(event) => {
              event.preventDefault();
              void handleDeleteAccount();
            }}>
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-400/30 dark:bg-red-950/30">
                <div>
                  <label htmlFor="delete-account-confirmation" className="mb-2 block text-sm font-medium text-red-800 dark:text-red-200">
                    {t("typeToConfirm", { word: confirmWord })}
                  </label>
                  <input
                    id="delete-account-confirmation"
                    type="text"
                    disabled={deletingAccount}
                    autoComplete="off"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder={confirmWord}
                    className="w-full rounded-lg border border-red-300 bg-white px-4 py-2 text-base text-gray-900 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20 dark:border-red-400/30 dark:bg-[#18191E] dark:text-white"
                  />
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteAccount(false);
                    setDeleteConfirmText("");
                    setError(null);
                  }}
                  disabled={deletingAccount}
                  className="flex-1 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-white/15 dark:bg-transparent dark:text-white dark:hover:bg-white/10"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={deletingAccount || deleteConfirmText !== confirmWord}
                  className="flex-1 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {deletingAccount ? t("deletingAccount") : t("deleteForever")}
                </button>
              </div>
            </form>
          )}
        </div>
        )}
      </main>

      <BottomNav />
    </div>
    </>
  );
}

