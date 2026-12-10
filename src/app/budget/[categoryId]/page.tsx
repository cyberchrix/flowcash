import { Suspense } from "react";
import { PageLoadingScreen } from "@/components/LoadingScreen";
import { CategoryBudgetView } from "./CategoryBudgetView";

export const dynamic = "force-dynamic";

export default function CategoryBudgetPage() {
  return (
    <Suspense fallback={<PageLoadingScreen />}>
      <CategoryBudgetView />
    </Suspense>
  );
}
