import { Suspense } from "react";
import { PageLoadingScreen } from "@/components/LoadingScreen";

export default function ExpensesLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<PageLoadingScreen />}>{children}</Suspense>;
}
