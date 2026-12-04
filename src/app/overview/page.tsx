"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LoadingScreen } from "@/components/LoadingScreen";

export default function OverviewPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/expenses");
  }, [router]);

  return <LoadingScreen />;
}
