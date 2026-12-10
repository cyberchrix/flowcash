import { Suspense } from "react";
import { PageLoadingScreen } from "@/components/LoadingScreen";
import { TransactionsView } from "./TransactionsView";

export const dynamic = "force-dynamic";

function TransactionsFallback() {
  return <PageLoadingScreen />;
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<TransactionsFallback />}>
      <TransactionsView />
    </Suspense>
  );
}
