"use client";

import Image from "next/image";

export function LoadingScreen() {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#F5F7FA] dark:bg-[#191A1F]">
      <Image
        src="/availo-logo.png"
        alt="Availo"
        width={140}
        height={155}
        priority
        className="h-auto w-28 animate-[availo-logo-fade_1.8s_ease-in-out_infinite]"
      />
    </div>
  );
}
