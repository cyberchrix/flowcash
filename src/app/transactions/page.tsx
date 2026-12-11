import { Suspense } from "react";
import { HistorySkeleton } from "@/components/finance/FinanceSkeleton";
import { TransactionsView } from "./TransactionsView";

export const dynamic = "force-dynamic";

function TransactionsFallback() {
  return <HistorySkeleton />;
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<TransactionsFallback />}>
      <TransactionsView />
    </Suspense>
  );
}
