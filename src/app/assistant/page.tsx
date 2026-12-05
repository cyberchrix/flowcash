"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AssistantPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/");
    window.dispatchEvent(new Event("availo-open-assistant"));
  }, [router]);

  return null;
}
