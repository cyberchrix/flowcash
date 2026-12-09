"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/24/outline";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale } from "@/contexts/LocaleContext";

const storageKey = "availo.welcome-tour.v1";
const openTourEvent = "availo:open-welcome-tour";
const slides = [
  { image: "/welcome/balance.webp", title: "welcomeBalanceTitle", description: "welcomeBalanceDescription" },
  { image: "/welcome/budgets.webp", title: "welcomeBudgetsTitle", description: "welcomeBudgetsDescription" },
  { image: "/welcome/forecast.webp", title: "welcomeForecastTitle", description: "welcomeForecastDescription" },
  { image: "/welcome/assistant.webp", title: "welcomeAssistantTitle", description: "welcomeAssistantDescription" },
] as const;

function subscribeToStorage(notify: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) notify();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

function shouldShowTour() {
  try {
    return localStorage.getItem(storageKey) !== "seen";
  } catch {
    return true;
  }
}

const serverSnapshot = () => false;

export function openWelcomeTour() {
  window.dispatchEvent(new Event(openTourEvent));
}

export function WelcomeTour() {
  const pathname = usePathname();
  const firstVisit = useSyncExternalStore(subscribeToStorage, shouldShowTour, serverSnapshot);
  const [dismissed, setDismissed] = useState(false);
  const [replayOpen, setReplayOpen] = useState(false);

  useEffect(() => {
    const show = () => setReplayOpen(true);
    window.addEventListener(openTourEvent, show);
    return () => window.removeEventListener(openTourEvent, show);
  }, []);

  const showOnFirstVisit = firstVisit && !dismissed && (pathname === "/" || pathname === "/auth");
  if (!replayOpen && !showOnFirstVisit) return null;

  return <TourDialog onDismiss={() => {
    try {
      localStorage.setItem(storageKey, "seen");
    } catch {
      // Dismiss for the current visit when browser storage is unavailable.
    }
    setDismissed(true);
    setReplayOpen(false);
  }} />;
}

function TourDialog({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const carousel = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const last = step === slides.length - 1;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  const goTo = (index: number) => {
    const element = carousel.current;
    if (!element || index < 0 || index >= slides.length) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ left: index * element.clientWidth, behavior: reduceMotion ? "instant" : "smooth" });
  };

  return (
    <dialog
      ref={dialog}
      aria-label={t("welcomeTourLabel")}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        goTo(step + (event.key === "ArrowRight" ? 1 : -1));
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-xl overscroll-contain rounded-[28px] border border-gray-200 bg-white p-0 text-gray-950 shadow-2xl backdrop:bg-[#0B0C10]/75 dark:border-white/10 dark:bg-[#18191E] dark:text-white"
    >
      <header className="flex items-center justify-between gap-3 px-5 pt-3 pb-2 sm:px-7">
        <div className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <Image src="/availo-mark.svg" width={32} height={16} alt="" unoptimized />
          Availo
        </div>
        <button type="button" onClick={onDismiss} className="min-h-11 rounded-lg px-2 text-sm font-medium text-gray-600 hover:underline dark:text-gray-300">
          {t("welcomeSkip")}
        </button>
      </header>

      <div
        ref={carousel}
        onScroll={(event) => {
          const element = event.currentTarget;
          if (!element.clientWidth) return;
          const index = Math.round(element.scrollLeft / element.clientWidth);
          setStep(Math.max(0, Math.min(slides.length - 1, index)));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
      >
        {slides.map(({ image, title, description }, index) => (
          <article key={image} aria-hidden={step !== index} className="w-full shrink-0 snap-start px-5 sm:px-7">
            <div className="relative h-[clamp(8rem,38dvh,17rem)] overflow-hidden rounded-[20px] bg-[#171426]">
              <Image
                src={image}
                alt=""
                fill
                loading={index === 0 ? "eager" : "lazy"}
                sizes="(max-width: 600px) calc(100vw - 64px), 520px"
                className="object-cover"
                unoptimized
              />
            </div>
            <h2 className="mt-5 text-2xl font-bold leading-tight tracking-tight">{t(title)}</h2>
            <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300">{t(description)}</p>
          </article>
        ))}
      </div>

      <footer className="px-5 pt-2 pb-5 sm:px-7 sm:pb-6">
        <p role="status" className="sr-only">
          {t("welcomeStep", { current: step + 1, total: slides.length })} · {t(slides[step].title)}
        </p>
        <div className="flex justify-center">
          {slides.map(({ image, title }, index) => (
            <button
              key={image}
              type="button"
              onClick={() => goTo(index)}
              aria-label={t(title)}
              aria-current={index === step ? "step" : undefined}
              className="flex size-11 items-center justify-center rounded-full"
            >
              <span className={index === step ? "h-2 w-6 rounded-full bg-flow-primary" : "size-2 rounded-full bg-gray-300 dark:bg-gray-600"} />
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          {step > 0 && (
            <button type="button" onClick={() => goTo(step - 1)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-medium hover:underline">
              <ArrowLeftIcon aria-hidden="true" className="size-4" />
              {t("welcomePrevious")}
            </button>
          )}
          <button type="button" onClick={last ? onDismiss : () => goTo(step + 1)} className="ml-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#6D4AFF] px-5 text-sm font-semibold text-white hover:bg-[#5935D6]">
            {t(last ? "welcomeDone" : "welcomeNext")}
            <ArrowRightIcon aria-hidden="true" className="size-4" />
          </button>
        </div>
      </footer>
    </dialog>
  );
}
