import { Suspense } from "react";
import { LoadingScreen } from "@/components/LoadingScreen";
import { CategoryBudgetView } from "./CategoryBudgetView";

export const dynamic = "force-dynamic";

export default function CategoryBudgetPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <CategoryBudgetView />
    </Suspense>
  );
}
