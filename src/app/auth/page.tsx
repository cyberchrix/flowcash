"use client";

import { Suspense, useState, useEffect } from "react";

// Force dynamic rendering to avoid build-time errors with Supabase
export const dynamic = "force-dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { enterGuest } from "@/lib/guest/session";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useAuth } from "@/hooks/useAuth";
import { motion } from "framer-motion";
import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";
import { useLocale } from "@/contexts/LocaleContext";
import { signUpWithEmail } from "./signup";
import { BANK_SETUP_PATH, needsBankSetup } from "@/lib/bankSetup";

export default function AuthPage() {
  return <Suspense fallback={<LoadingScreen />}><AuthForm /></Suspense>;
}

function AuthForm() {
  const { user, loading: authLoading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const callbackError = useSearchParams().get("error");
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signupPending, setSignupPending] = useState(false);
  const displayedError = error ?? (callbackError === "confirmation"
    ? t("authConfirmationInvalid")
    : callbackError === "confirmation-session" ? t("authConfirmationSession")
    : callbackError === "callback" ? t("authCallbackFailed") : null);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace(needsBankSetup(user) ? BANK_SETUP_PATH : "/");
    }
  }, [user, authLoading, router]);

  if (authLoading) {
    return <LoadingScreen />;
  }

  if (user) {
    return null;
  }

  const handleOAuthSignIn = async (provider: "google" | "facebook") => {
    setError(null);
    setLoading(true);

    try {
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo },
      });
      if (error) throw error;
    } catch (err: any) {
      let errorMessage = err?.message || `Erreur lors de la connexion avec ${provider}`;
      if (errorMessage.includes("redirect_uri") || errorMessage.includes("redirect")) {
        errorMessage = `URL de redirection non autorisée. Vérifiez la configuration ${provider === "google" ? "Google" : "Facebook"}.`;
      }
      setError(errorMessage);
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isLogin) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error?.code === "email_not_confirmed") {
          setError(t("authEmailNotConfirmed"));
          return;
        }
        if (error) throw error;
        router.replace(data.user && needsBankSetup(data.user) ? BANK_SETUP_PATH : "/");
        router.refresh();
      } else {
        const result = await signUpWithEmail(email, password, `${window.location.origin}/auth/callback?flow=signup`);
        if (result === "signed-in") {
          window.location.assign(BANK_SETUP_PATH);
          return;
        }
        if (result) {
          setError(t(result));
          return;
        }
        setPassword("");
        setIsLogin(true);
        setSignupPending(true);
        if (callbackError) router.replace("/auth");
      }
    } catch (err: any) {
      let errorMessage = err?.message || "Une erreur est survenue";
      if (errorMessage.includes("User already registered") || errorMessage.includes("already registered")) {
        errorMessage = "Cet email est déjà utilisé. Essayez de vous connecter.";
      } else if (errorMessage.includes("Invalid email")) {
        errorMessage = "Format d'email invalide.";
      } else if (errorMessage.includes("Password") || errorMessage.includes("password")) {
        errorMessage = "Le mot de passe doit contenir au moins 6 caractères.";
      } else if (errorMessage.includes("Invalid login")) {
        errorMessage = "Email ou mot de passe incorrect.";
      }
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-5 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,#FFE8F1_0%,#F5F7FA_45%,#EEF2F8_100%)] dark:bg-[radial-gradient(ellipse_at_top,#2A1F2E_0%,#191A1F_50%,#14151A_100%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-[36rem] -translate-x-1/2 rounded-full bg-[#FF2D8A]/10 blur-3xl dark:bg-[#FF2D8A]/15"
      />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="relative w-full max-w-sm"
      >
        <div className="mb-10 text-center">
          <img src="/availo-mark.svg" alt="" className="mx-auto h-14 w-auto" />
          <p className="mt-4 text-[2rem] font-semibold tracking-tight text-[#111827] dark:text-[#F8F9FC]">Availo</p>
          <p className="mt-1 text-[15px] text-[#6B7280] dark:text-[#A6ADBE]">
            {isLogin ? "Connexion" : "Créer un compte"}
          </p>
        </div>

        {displayedError && (
          <div role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
            {displayedError}
          </div>
        )}
        {signupPending && (
          <p role="status" className="mb-4 rounded-2xl border border-[#E6E8EE] bg-white/80 px-4 py-3 text-sm text-[#111827] dark:border-[#30323B] dark:bg-[#12141A]/80 dark:text-[#F8F9FC]">
            {t("authCheckEmail")}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="block">
            <span className="sr-only">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              required
              autoComplete="email"
              className="w-full rounded-2xl border border-[#E6E8EE] bg-white/80 px-4 py-3.5 text-base text-[#111827] outline-none placeholder:text-[#9299AC] focus:border-[#FF2D8A]/50 focus:ring-2 focus:ring-[#FF2D8A]/15 dark:border-[#30323B] dark:bg-[#12141A]/80 dark:text-[#F8F9FC]"
            />
          </label>

          <label className="block">
            <span className="sr-only">Mot de passe</span>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mot de passe"
                required
                minLength={6}
                autoComplete={isLogin ? "current-password" : "new-password"}
                className="w-full rounded-2xl border border-[#E6E8EE] bg-white/80 px-4 py-3.5 pr-12 text-base text-[#111827] outline-none placeholder:text-[#9299AC] focus:border-[#FF2D8A]/50 focus:ring-2 focus:ring-[#FF2D8A]/15 dark:border-[#30323B] dark:bg-[#12141A]/80 dark:text-[#F8F9FC]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((open) => !open)}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[#9299AC] hover:text-[#6B7280] dark:hover:text-[#F8F9FC]"
                aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              >
                {showPassword ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
              </button>
            </div>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="mt-1 w-full rounded-2xl bg-[#FF2D8A] px-4 py-3.5 text-[15px] font-semibold text-white transition hover:bg-[#FF2D8A]/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Chargement..." : isLogin ? "Se connecter" : "S'inscrire"}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#E6E8EE] dark:bg-[#30323B]" />
          <span className="text-[13px] text-[#9299AC]">ou</span>
          <div className="h-px flex-1 bg-[#E6E8EE] dark:bg-[#30323B]" />
        </div>

        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => handleOAuthSignIn("google")}
            disabled={loading}
            aria-label="Continuer avec Google"
            className="flex h-14 w-14 items-center justify-center rounded-full border border-[#E6E8EE] bg-white shadow-sm transition hover:bg-[#F8F9FC] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#30323B] dark:bg-[#12141A] dark:hover:bg-[#1A1C24]"
          >
            <svg className="h-6 w-6" viewBox="0 0 24 24" aria-hidden>
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => handleOAuthSignIn("facebook")}
            disabled={loading}
            aria-label="Continuer avec Facebook"
            className="flex h-14 w-14 items-center justify-center rounded-full border border-[#E6E8EE] bg-white shadow-sm transition hover:bg-[#F8F9FC] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#30323B] dark:bg-[#12141A] dark:hover:bg-[#1A1C24]"
          >
            <svg className="h-6 w-6" fill="#1877F2" viewBox="0 0 24 24" aria-hidden>
              <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
            </svg>
          </button>
        </div>

        <div className="mt-10 space-y-4 text-center">
          <button
            type="button"
            onClick={() => {
              enterGuest();
              window.location.assign("/");
            }}
            className="text-[15px] font-medium text-[#6B7280] underline-offset-4 hover:text-[#111827] hover:underline dark:text-[#A6ADBE] dark:hover:text-[#F8F9FC]"
          >
            Continuer en invité · mode démo
          </button>

          <button
            type="button"
            onClick={() => {
              setIsLogin((value) => !value);
              setError(null);
              setSignupPending(false);
              if (callbackError) router.replace("/auth");
            }}
            className="block w-full text-[13px] text-[#9299AC] hover:text-[#6B7280] dark:hover:text-[#A6ADBE]"
          >
            {isLogin ? "Pas encore de compte ? S'inscrire" : "Déjà un compte ? Se connecter"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
