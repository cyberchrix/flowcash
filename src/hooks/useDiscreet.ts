"use client";

import { useSyncExternalStore } from "react";
import { readDiscreet, subscribeDiscreet, toggleDiscreet } from "@/lib/discreet";

export function useDiscreet() {
  const discreet = useSyncExternalStore(subscribeDiscreet, readDiscreet, () => false);
  return { discreet, toggleDiscreet };
}
