import { Suspense } from "react";
import { LoadingScreen } from "@/components/LoadingScreen";
import { TransactionsView } from "./TransactionsView";

export const dynamic = "force-dynamic";

function TransactionsFallback() {
  return <LoadingScreen />;
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<TransactionsFallback />}>
      <TransactionsView />
    </Suspense>
  );
}
