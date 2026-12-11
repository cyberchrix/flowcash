"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeftIcon, ChevronDownIcon, ChevronRightIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { CategoryIcon } from "@/components/finance/categoryIcon";
import { SearchSkeleton } from "@/components/finance/FinanceSkeleton";
import { useLocale } from "@/contexts/LocaleContext";
import { useAuth } from "@/hooks/useAuth";
import { useDiscreet } from "@/hooks/useDiscreet";
import { useAccountChoice } from "@/hooks/useAccountChoice";
import { HIDDEN_AMOUNT } from "@/lib/discreet";
import { accountKey, accountName, collectAccounts, knownAccounts, rememberAccounts } from "@/lib/finance/accounts";
import { formatISODate } from "@/lib/finance/period";
import { getCategories } from "@/lib/supabase/categories";
import { getTransactions } from "@/lib/supabase/transactions";
import { localizedCategoryName } from "@/lib/transactions/categoryNames";
import { normalizeSearchText } from "@/lib/transactions/normalize";
import { operationSearchResultsPath, readOperationSearch, saveOperationSearch, searchAmountCents, searchDateShortcut, type OperationSearchCriteria } from "@/lib/transactions/operationSearch";

type Data = { accounts: ReturnType<typeof knownAccounts>; categories: Awaited<ReturnType<typeof getCategories>> };
type Panel = "form" | "dates" | "categories" | "accounts" | "amounts";
type Amount = OperationSearchCriteria["amount"];
const emptyAmount: Amount = { direction: "all", exact: "", min: "", max: "" };
const emptyDates = { start: "", end: "" };
const field = "min-h-12 w-full min-w-0 rounded-xl border border-gray-200 bg-white px-3 text-base dark:border-white/15 dark:bg-[#17191F]";
const action = "min-h-12 w-full rounded-xl bg-flow-primary px-4 font-semibold text-white disabled:opacity-40";
const iconButton = "grid size-11 shrink-0 place-items-center rounded-full bg-gray-100 dark:bg-white/10";
const screenSlide = {
  enter: (direction: number) => ({ x: `${direction * 100}%` }),
  active: { x: 0 },
  exit: (direction: number) => ({ x: `${direction * -100}%` }),
};

export function OperationSearchView({ returnTo, resume }: { returnTo: string; resume: boolean }) {
  const { user, loading } = useAuth();
  const { t } = useLocale();
  if (loading) return <SearchSkeleton />;
  if (!user) return <main className="mx-auto max-w-md p-6"><Link href="/auth">{t("scheduledExpenseSignIn")}</Link></main>;
  return <SearchScreen key={user.id} userId={user.id} returnTo={resume ? operationSearchResultsPath : returnTo} resume={resume} />;
}

function SearchScreen({ userId, returnTo, resume }: { userId: string; returnTo: string; resume: boolean }) {
  const router = useRouter();
  const { locale, t } = useLocale();
  const { discreet } = useDiscreet();
  const { selectedId } = useAccountChoice();
  const [load, setLoad] = useState<{ data?: Data; error?: true }>({});
  const [attempt, setAttempt] = useState(0);
  const [panel, setPanel] = useState<Panel>("form");
  const [direction, setDirection] = useState(1);
  const [exitTo, setExitTo] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  const [initial] = useState(() => resume ? readOperationSearch(userId) : null);
  const [query, setQuery] = useState(initial?.query ?? "");
  const [dates, setDates] = useState(initial ? { start: initial.start, end: initial.end } : emptyDates);
  const [dateDraft, setDateDraft] = useState(emptyDates);
  const [amount, setAmount] = useState(initial?.amount ?? emptyAmount);
  const [amountDraft, setAmountDraft] = useState(emptyAmount);
  const [accountSelection, setAccountSelection] = useState<string | null>(initial?.accountId ?? null);
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [categoryParent, setCategoryParent] = useState("");
  const [categoryQuery, setCategoryQuery] = useState("");
  const showPanel = (next: Panel) => {
    setDirection(next === "form" ? -1 : 1);
    setPanel(next);
  };

  useEffect(() => {
    let cancelled = false;
    const loadAccounts = async () => {
      const known = knownAccounts(userId);
      if (known.length) return known;
      const rows = await getTransactions(userId, {});
      if (cancelled) return [];
      return rememberAccounts(userId, collectAccounts(rows.map((row) => ({
        accountId: accountKey(row.account_number, row.account_label),
        accountName: accountName(row.account_number, row.account_label),
        date: row.transaction_date,
      })).filter(({ accountId }) => Boolean(accountId))));
    };
    Promise.all([loadAccounts(), getCategories(userId)])
      .then(([accounts, categories]) => {
        if (!cancelled) setLoad({ data: { accounts, categories } });
      })
      .catch(() => {
        if (!cancelled) setLoad({ error: true });
      });
    return () => { cancelled = true; };
  }, [attempt, userId]);

  const accounts = load.data?.accounts ?? [];
  const categoryById = useMemo(() => new Map(load.data?.categories.map((category) => [category.id, category])), [load.data]);
  const accountId = accountSelection ?? (accounts.some(({ id }) => id === selectedId) ? selectedId ?? "" : "");
  const category = categoryId ? categoryById.get(categoryId) : undefined;
  const categoryName = (item: Data["categories"][number]) => localizedCategoryName(item, locale);
  const accountLabel = (account: (typeof accounts)[number]) => {
    const number = account.id.split("\u0000")[0].replace(/\s/g, "");
    return /\d/.test(number) && number.length >= 4 ? `${account.name === account.id.split("\u0000")[0] ? t("accountName") : account.name} · •••• ${number.slice(-4)}`
      : account.name || t("accountName");
  };
  const selectedAccount = accounts.find(({ id }) => id === accountId);
  const dateLabel = (date: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(date));
  const periodLabel = (range: typeof dates) => [range.start, range.end].filter((date, index, list) => Boolean(date) && list.indexOf(date) === index).map(dateLabel).join(" – ");
  const amountLabel = (value: Amount) => {
    const direction = value.direction === "all" ? "" : t(value.direction === "expense" ? "expenses" : "income");
    const number = value.exact || [value.min, value.max].filter(Boolean).join(" – ");
    return [direction, number && (discreet ? HIDDEN_AMOUNT : number)].filter(Boolean).join(" · ") || t("operationSearchAllAmounts");
  };
  const amountValid = [amountDraft.exact, amountDraft.min, amountDraft.max].every((value) => !value.trim() || searchAmountCents(value) !== null)
    && (searchAmountCents(amountDraft.min) ?? 0) <= (searchAmountCents(amountDraft.max) ?? Infinity);
  const dateValid = !dateDraft.start || !dateDraft.end || dateDraft.start <= dateDraft.end;
  const categoryNeedle = normalizeSearchText(categoryQuery);
  const categories = [...categoryById.values()].filter((item) => categoryNeedle
    ? normalizeSearchText([item.name, localizedCategoryName(item, "fr"), localizedCategoryName(item, "en")].join(" ")).includes(categoryNeedle)
    : categoryParent ? item.parent_id === categoryParent : !item.parent_id || !categoryById.has(item.parent_id))
    .sort((left, right) => categoryName(left).localeCompare(categoryName(right), locale));
  const openFilter = (next: Panel) => {
    if (next === "dates") setDateDraft(dates);
    if (next === "amounts") setAmountDraft(amount);
    if (next === "categories") { setCategoryQuery(""); setCategoryParent(""); }
    showPanel(next);
  };
  const titles = {
    form: t("searchTransactions"),
    dates: t("operationSearchDates"),
    categories: t("settingsCategories"),
    accounts: t("operationSearchAccounts"),
    amounts: t("operationSearchAmounts"),
  };

  return (
    <main className="mx-auto grid h-dvh w-full max-w-md grid-cols-1 grid-rows-1 overflow-hidden bg-[#F5F7FA] text-gray-900 dark:bg-[#0B0C10] dark:text-white lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none">
      <AnimatePresence custom={direction} onExitComplete={() => {
        if (exitTo) router.replace(exitTo);
      }}>
        {!exitTo && (
          <motion.div
            key={panel === "categories" ? `categories:${categoryParent}` : panel}
            custom={direction}
            variants={screenSlide}
            initial={reduceMotion ? false : "enter"}
            animate="active"
            exit={reduceMotion ? undefined : "exit"}
            transition={{ duration: reduceMotion ? 0 : 0.26, ease: "easeInOut" }}
            className="col-start-1 row-start-1 min-h-0 min-w-0 overflow-y-auto"
          >
            <div className="w-full px-4 pb-[max(3rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
              <header className="mb-6 flex items-center gap-3">
                {panel === "form" ? (
                  <Link
                    href={returnTo}
                    replace
                    aria-label={t("close")}
                    className={iconButton}
                    onNavigate={(event) => {
                      if (reduceMotion) return;
                      event.preventDefault();
                      setDirection(-1);
                      setExitTo(returnTo);
                    }}
                  >
                    <XMarkIcon aria-hidden="true" className="size-5" />
                  </Link>
                ) : (
                  <button type="button" aria-label={t("close")} className={iconButton} onClick={() => showPanel("form")}><ArrowLeftIcon aria-hidden="true" className="size-5" /></button>
                )}
                <div className="min-w-0 flex-1">
                  <h1 className="truncate text-xl font-semibold">{titles[panel]}</h1>
                </div>
                {(panel === "dates" || panel === "amounts") && (
                  <button type="button" className="min-h-11 text-sm font-medium text-flow-primary" onClick={() => panel === "dates" ? setDateDraft(emptyDates) : setAmountDraft(emptyAmount)}>{t("resetFilters")}</button>
                )}
              </header>

              {panel === "form" && (
                <form className="space-y-5" onSubmit={(event) => {
                  event.preventDefault();
                  if (!load.data) return;
                  saveOperationSearch(userId, { query: query.trim(), ...dates, accountId, categoryId, amount });
                  router.replace(operationSearchResultsPath);
                }}>
                  <label className="block rounded-2xl border border-gray-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#17191F]">
                    <span className="text-sm font-medium text-gray-600 dark:text-gray-400">{t("operationSearchLabel")}</span>
                    <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("operationSearchPlaceholder")} className="mt-1 block w-full bg-transparent py-1 text-base outline-none focus-visible:ring-2 focus-visible:ring-flow-primary" />
                  </label>
                  <section aria-label={t("operationSearchRefine")}>
                    <h2 className="mb-2 text-sm font-semibold">{t("operationSearchRefine")}</h2>
                    <div className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#17191F]">
                      {([
                        ["dates", titles.dates, periodLabel(dates) || t("allDates")],
                        ["categories", titles.categories, category ? categoryName(category) : t("allCategories")],
                        ["accounts", titles.accounts, selectedAccount ? accountLabel(selectedAccount) : t("operationSearchAllAccounts")],
                        ["amounts", titles.amounts, amountLabel(amount)],
                      ] as const).map(([key, title, value]) => (
                        <button key={key} type="button" onClick={() => openFilter(key)} disabled={!load.data && (key === "categories" || key === "accounts")} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-sm disabled:opacity-50">
                          <span className="shrink-0 font-medium">{title}</span>
                          {!load.data && !load.error && (key === "categories" || key === "accounts") ? (
                            <span aria-hidden="true" className="finance-placeholder ml-auto h-3 w-24 rounded-full" />
                          ) : (
                            <span className="ml-auto min-w-0 truncate text-right text-gray-600 dark:text-gray-400">{value}</span>
                          )}
                          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
                        </button>
                      ))}
                    </div>
                  </section>
                  {load.error ? (
                    <div role="alert" className="space-y-2 text-sm"><p>{t("operationSearchLoadError")}</p><button type="button" className={action} onClick={() => { setLoad({}); setAttempt((value) => value + 1); }}>{t("operationSearchRetry")}</button></div>
                  ) : <button type="submit" className={action} disabled={!load.data}>{t(load.data ? "operationSearchSubmit" : "operationSearchLoading")}</button>}
                </form>
              )}

              {panel === "dates" && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-3">
                    {(["start", "end"] as const).map((key) => (
                      <label key={key} className="min-w-0 space-y-1 text-sm font-medium">{t(key === "start" ? "operationSearchDateStart" : "operationSearchDateEnd")}
                        <input type="date" className={field} value={dateDraft[key]} onChange={(event) => setDateDraft({ ...dateDraft, [key]: event.target.value })} />
                      </label>
                    ))}
                  </div>
                  <section>
                    <h2 className="mb-2 text-sm font-semibold">{t("operationSearchShortcuts")}</h2>
                    <div className="divide-y divide-gray-200 rounded-2xl bg-gray-100 px-4 dark:divide-white/10 dark:bg-white/5">
                      {([
                        ["currentMonth", 1, false], ["operationSearchPreviousMonth", 1, true],
                        ["operationSearchLastMonths", 3, false], ["operationSearchLastMonths", 6, false], ["operationSearchLastMonths", 12, false],
                      ] as const).map(([label, count, previous]) => {
                        const value = searchDateShortcut(formatISODate(new Date()), count, previous);
                        const active = dateDraft.start === value.start && dateDraft.end === value.end;
                        return <button key={`${count}-${previous}`} type="button" aria-pressed={active} onClick={() => setDateDraft(value)} className="block min-h-14 w-full py-3 text-left">
                          <span className={`block text-sm font-semibold ${active ? "text-flow-primary" : ""}`}>{t(label, { count })}</span>
                          <span className="block text-xs text-gray-600 dark:text-gray-400">{periodLabel(value)}</span>
                        </button>;
                      })}
                    </div>
                  </section>
                  {!dateValid && <p role="alert" className="text-sm text-red-500">{t("operationSearchInvalidDates")}</p>}
                  <button type="button" className={action} disabled={!dateValid} onClick={() => { setDates(dateDraft); showPanel("form"); }}>{t("operationSearchApply")}</button>
                </div>
              )}

              {panel === "categories" && (
                <div className="space-y-3">
                  <label className="flex items-center gap-2 rounded-xl bg-gray-100 px-3 dark:bg-white/10">
                    <MagnifyingGlassIcon aria-hidden="true" className="size-5 shrink-0 text-gray-500" />
                    <input type="search" value={categoryQuery} onChange={(event) => setCategoryQuery(event.target.value)} aria-label={t("operationSearchFindCategory")} placeholder={t("operationSearchFindCategory")} className="min-h-12 w-full bg-transparent text-base" />
                  </label>
                  <button type="button" className="min-h-11 text-sm font-medium text-flow-primary" onClick={() => { setCategoryId(categoryParent); showPanel("form"); }}>
                    {categoryParent && categoryById.has(categoryParent) ? categoryName(categoryById.get(categoryParent)!) : t("allCategories")}
                  </button>
                  {categoryParent && <button type="button" className="ml-4 min-h-11 text-sm" onClick={() => { setDirection(-1); setCategoryParent(""); setCategoryQuery(""); }}>{t("operationSearchAllGroups")}</button>}
                  <div className="grid grid-cols-2 gap-3">
                    {categories.map((item) => {
                      const childCount = [...categoryById.values()].filter((child) => child.parent_id === item.id).length;
                      return <button key={item.id} type="button" onClick={() => {
                        if (childCount) { setDirection(1); setCategoryParent(item.id); setCategoryQuery(""); }
                        else { setCategoryId(item.id); showPanel("form"); }
                      }} className="flex min-h-24 flex-col items-start justify-between gap-2 rounded-2xl px-3 py-3 text-left" style={{ backgroundColor: `${item.color}24` }}>
                        <span style={{ color: item.color }}><CategoryIcon name={`${item.name} ${localizedCategoryName(item, "en")}`} className="size-6" /></span>
                        <span className="break-words text-sm font-semibold">{categoryName(item)}</span>
                        {childCount > 0 && <span className="text-xs text-gray-600 dark:text-gray-400">{t("operationSearchSubcategories", { count: childCount })}</span>}
                      </button>;
                    })}
                  </div>
                  {!categories.length && <p className="text-sm text-gray-500">{t("noSearchResults")}</p>}
                </div>
              )}

              {panel === "accounts" && (
                <div className="divide-y divide-gray-200 rounded-2xl border border-gray-200 bg-white px-4 dark:divide-white/10 dark:border-white/10 dark:bg-[#17191F]">
                  {[{ id: "", name: t("operationSearchAllAccounts") }, ...accounts.map((item) => ({ id: item.id, name: accountLabel(item) }))].map((item) => (
                    <button key={item.id} type="button" aria-pressed={accountId === item.id} onClick={() => { setAccountSelection(item.id); showPanel("form"); }} className="flex min-h-14 w-full items-center justify-between gap-2 text-left text-sm">
                      {item.name}{accountId === item.id && <span aria-hidden="true" className="text-flow-primary">✓</span>}
                    </button>
                  ))}
                </div>
              )}

              {panel === "amounts" && (
                <div className="space-y-5">
                  <label className="block space-y-1 text-sm font-medium">{t("operationSearchDirection")}
                    <span className="relative block">
                      <select className={`${field} appearance-none pr-10`} value={amountDraft.direction} onChange={(event) => setAmountDraft({ ...amountDraft, direction: event.target.value as Amount["direction"] })}>
                        <option value="all">{t("operationSearchAllAmounts")}</option>
                        <option value="expense">{t("expenses")}</option>
                        <option value="income">{t("income")}</option>
                      </select>
                      <ChevronDownIcon aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
                    </span>
                  </label>
                  {(["exact", "min", "max"] as const).map((key) => (
                    <label key={key} className="block space-y-1 text-sm font-medium">{t(key === "exact" ? "operationSearchExact" : key === "min" ? "operationSearchMin" : "operationSearchMax")}
                      <input type="text" inputMode="decimal" className={field} value={amountDraft[key]} onChange={(event) => setAmountDraft(key === "exact"
                        ? { ...amountDraft, exact: event.target.value, min: "", max: "" }
                        : { ...amountDraft, exact: "", [key]: event.target.value })} />
                    </label>
                  ))}
                  {!amountValid && <p role="alert" className="text-sm text-red-500">{t("operationSearchInvalidAmounts")}</p>}
                  <button type="button" className={action} disabled={!amountValid} onClick={() => { setAmount(amountDraft); showPanel("form"); }}>{t("operationSearchApply")}</button>
                </div>
              )}

            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
