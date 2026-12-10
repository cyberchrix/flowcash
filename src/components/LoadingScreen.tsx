"use client";

import { useLayoutEffect, useRef } from "react";
import { useLocale } from "@/contexts/LocaleContext";
import { translate } from "@/lib/i18n/messages";

let holders = 0;
let host: HTMLDivElement | null = null;
let hideTask = 0;
const overlayClass = "fixed inset-0 z-[200] flex flex-col items-center justify-center gap-4 bg-[#F5F7FA] px-6 dark:bg-[#191A1F]";
const baselineClass = "loading-baseline max-w-xs text-center text-sm font-medium leading-relaxed text-gray-600 dark:text-[#A6ADBE]";

function LoadingContent({ baseline }: { baseline: string }) {
  return (
    <>
      <img src="/availo-loader.svg" alt="" width={112} height={56} className="h-auto w-28 motion-reduce:hidden" />
      <img src="/availo-mark.svg" alt="" width={112} height={56} className="hidden h-auto w-28 motion-reduce:block" />
      <p className={baselineClass}>{baseline}</p>
    </>
  );
}

export function PageLoadingScreen() {
  const { t } = useLocale();
  return (
    <div
      data-availo-loading=""
      role="status"
      className="mx-auto flex h-dvh w-full max-w-md flex-col items-center justify-center gap-4 bg-flowBg px-6 pb-[calc(6.25rem+env(safe-area-inset-bottom))] dark:bg-transparent lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none lg:pb-0"
    >
      <LoadingContent baseline={t("loaderBaseline")} />
    </div>
  );
}

function ensureHost() {
  if (host?.isConnected) return host;
  host = document.createElement("div");
  host.setAttribute("data-availo-loading", "");
  host.className = overlayClass;
  host.style.backgroundColor = "Canvas";
  const image = document.createElement("img");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  image.src = reduce ? "/availo-mark.svg" : "/availo-loader.svg";
  image.alt = "";
  image.width = 112;
  image.height = 56;
  image.className = "h-auto w-28";
  const baseline = document.createElement("p");
  baseline.className = baselineClass;
  host.append(image, baseline);
  document.body.appendChild(host);
  return host;
}

export function LoadingScreen() {
  const { locale } = useLocale();
  const baseline = translate(locale, "loaderBaseline");
  const inlineRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    holders += 1;
    hideTask += 1;
    ensureHost();
    if (inlineRef.current) inlineRef.current.hidden = true;
    return () => {
      holders -= 1;
      if (holders > 0) return;
      const token = ++hideTask;
      queueMicrotask(() => {
        if (token !== hideTask || holders > 0 || !host) return;
        host.remove();
        host = null;
      });
    };
  }, []);

  useLayoutEffect(() => {
    const text = host?.querySelector("p");
    if (text) text.textContent = baseline;
  }, [baseline]);

  return (
    <div ref={inlineRef} className={overlayClass} style={{ backgroundColor: "Canvas" }}>
      <LoadingContent baseline={baseline} />
    </div>
  );
}
