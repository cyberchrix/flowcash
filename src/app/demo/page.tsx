"use client";

import { useEffect } from "react";
import { LoadingScreen } from "@/components/LoadingScreen";
import { enterGuest } from "@/lib/guest/session";

export default function DemoPage() {
  useEffect(() => {
    enterGuest();
    window.location.replace("/");
  }, []);

  return <LoadingScreen />;
}
