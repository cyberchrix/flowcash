"use client";

import { useLayoutEffect, useRef } from "react";

let holders = 0;
let host: HTMLDivElement | null = null;
let hideTask = 0;

function ensureHost() {
  if (host?.isConnected) return host;
  host = document.createElement("div");
  host.setAttribute("data-availo-loading", "");
  host.className = "fixed inset-0 z-[200] flex items-center justify-center bg-[#F5F7FA] dark:bg-[#191A1F]";
  host.style.backgroundColor = "Canvas";
  const image = document.createElement("img");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  image.src = reduce ? "/availo-mark.svg" : "/availo-loader.svg";
  image.alt = "";
  image.width = 112;
  image.height = 56;
  image.className = "h-auto w-28";
  host.appendChild(image);
  document.body.appendChild(host);
  return host;
}

export function LoadingScreen() {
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

  return (
    <div ref={inlineRef} className="fixed inset-0 z-[200] flex items-center justify-center bg-[#F5F7FA] dark:bg-[#191A1F]" style={{ backgroundColor: "Canvas" }}>
      <img src="/availo-loader.svg" alt="" width={112} height={56} className="h-auto w-28 motion-reduce:hidden" />
      <img src="/availo-mark.svg" alt="" width={112} height={56} className="hidden h-auto w-28 motion-reduce:block" />
    </div>
  );
}
