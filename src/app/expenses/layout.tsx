import { Suspense } from "react";
import { LoadingScreen } from "@/components/LoadingScreen";

export default function ExpensesLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<LoadingScreen />}>{children}</Suspense>;
}
