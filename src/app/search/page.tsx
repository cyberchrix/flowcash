import { OperationSearchView } from "./OperationSearchView";

export default async function SearchPage({ searchParams }: {
  searchParams: Promise<{ from?: string | string[]; resume?: string }>;
}) {
  const { from, resume } = await searchParams;
  const returnTo = typeof from === "string" && /^\/(?:analytics|charts|transactions|budget(?:\/[\w-]+)?|expenses|parameters|account|assistant|history|calendar)?$/.test(from)
    ? from
    : "/";
  return <OperationSearchView returnTo={returnTo} resume={returnTo === "/transactions" && resume === "1"} />;
}
