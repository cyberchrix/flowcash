"use client";

import { useLayoutEffect, useRef } from "react";
import Image from "next/image";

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
  image.src = "/availo-logo.png";
  image.alt = "";
  image.width = 64;
  image.height = 71;
  image.className = "h-auto w-16";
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
      <Image src="/availo-logo.png" alt="" width={64} height={71} priority className="h-auto w-16" />
    </div>
  );
}
