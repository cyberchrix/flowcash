"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";

export function LoadingScreen() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const screen = (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-[#F5F7FA] dark:bg-[#191A1F]"
      style={{ backgroundColor: "Canvas" }}
    >
      <Image
        src="/availo-logo.png"
        alt=""
        width={64}
        height={71}
        priority
        className="h-auto w-16 animate-[availo-logo-fade_1.8s_ease-in-out_infinite]"
      />
    </div>
  );

  if (mounted) return createPortal(screen, document.body);
  return screen;
}
