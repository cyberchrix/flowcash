import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createCookieClient } from "@/lib/supabase/server";
import { accountKey, openingApplies } from "@/lib/finance/accounts";
import { assistantChart, collectChartSource, type ChartSources } from "@/lib/finance/assistantChart";
import { assistantFeedbackContext, cleanAssistantHistory } from "@/lib/finance/assistantConversation";
import { formatAssistantReply } from "@/lib/finance/assistantReply";
import { monthStartForRule, readPaydayRule } from "@/lib/finance/salaryPeriod";
import { assistantMonthArguments, resolveAssistantMonth } from "@/lib/finance/assistantPeriod";
import { type HistorySource, type AssistantEvidence } from "@/lib/finance/assistantSource";
import { chargesFromExpenses, type OutlookExpense } from "@/lib/finance/periodOutlook";
import { forecastBudgetsFromRows, type ForecastBudget } from "@/lib/finance/variableForecast";
import { AgentKind, AgentOperation, buildLedger, categoryCatalog, incomeCatalog, operationsFromBank, OutlookContext, runAgentTool } from "@/lib/finance/spendingAgent";
import type { SpendingTransaction } from "@/lib/finance/spending";

const responseCacheTtlMs = 5 * 60_000;
const responseCacheLimit = 64;
const responseCache = new Map<string, { body: string; expiresAt: number }>();
const privateResponseHeaders = { "Cache-Control": "private, no-store", "Content-Type": "application/json" };

const TOOLS = [
  {
    type: "function",
    function: {
      name: "list_periods",
      description: "Recent periods with income, spending and the number of expenses. The current period is the one that contains today.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "period_detail",
      description: "Income, net spending, expense count and the largest categories for one period.",
      parameters: {
        type: "object",
        properties: { period: { type: "string", description: "YYYY-MM, current, or previous" } },
        required: ["period"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "top_merchants",
      description: "Largest merchants by spending for one period.",
      parameters: {
        type: "object",
        properties: { period: { type: "string", description: "YYYY-MM, current, or previous" } },
        required: ["period"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "spending_total",
      description: "Complete total for a category or merchant in a funded period or between calendar dates. You choose basis: spending or income.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Word from the category or merchant, such as tabac" },
          basis: { type: "string", enum: ["spending", "income"], description: "spending is the default. Choose income for salary, pay, or other money received." },
          from: { type: "string", description: "Inclusive start, YYYY-MM or YYYY-MM-DD. YYYY-MM starts on the first day." },
          to: { type: "string", description: "Inclusive end, YYYY-MM or YYYY-MM-DD. Defaults to today." },
          period: { type: "string", description: "One funded month (YYYY-MM, current or previous). Omit from and to when using period." },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_operations",
      description: "Sample of operations whose merchant or category contains a word. The euros field is the complete total; do not add the sample.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          from: { type: "string", description: "Optional inclusive start, YYYY-MM or YYYY-MM-DD" },
          to: { type: "string", description: "Optional inclusive end, YYYY-MM or YYYY-MM-DD" },
          period: { type: "string", description: "Optional YYYY-MM, current, or previous" },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "period_outlook",
      description: "Current balance, upcoming charges, variable spending still expected, and the forecast. These are the same figures as the home balance. Call this for a balance, a forecast, money left, or charges still to come.",
      parameters: {
        type: "object",
        properties: { period: { type: "string", description: "YYYY-MM, current, or previous. Defaults to current." } },
        additionalProperties: false,
      },
    },
  },
];

type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: unknown;
  tool_call_id?: string;
};


function cleanGuestOperations(value: unknown): AgentOperation[] {
  if (!Array.isArray(value)) return [];
  const operations: AgentOperation[] = [];
  for (const item of value.slice(0, 4000)) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    if (typeof row.amountCents !== "number" || !Number.isFinite(row.amountCents)) continue;
    const kind: AgentKind = row.kind === "income" || row.kind === "transfer" ? row.kind : "expense";
    operations.push({
      id: typeof row.id === "string" ? row.id.slice(0, 80) : undefined,
      date: row.date,
      amountCents: Math.round(row.amountCents),
      kind,
      salary: row.salary === true,
      category: typeof row.category === "string" ? row.category.slice(0, 80) : "Uncategorized",
      group: typeof row.group === "string" ? row.group.slice(0, 80) : "",
      merchant: typeof row.merchant === "string" ? row.merchant.slice(0, 80) : "",
      categoryId: typeof row.categoryId === "string" ? row.categoryId.slice(0, 80) : null,
    });
  }
  return operations;
}

function cleanGuestOutlook(value: unknown): OutlookContext | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const categories = Array.isArray(row.categories)
    ? row.categories.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const category = item as { id?: unknown; name?: unknown; nameEn?: unknown; parentId?: unknown };
        if (typeof category.id !== "string" || typeof category.name !== "string") return [];
        return [{
          id: category.id.slice(0, 80), name: category.name.slice(0, 80),
          nameEn: typeof category.nameEn === "string" ? category.nameEn.slice(0, 80) : null,
          parentId: typeof category.parentId === "string" ? category.parentId.slice(0, 80) : null,
        }];
      }).slice(0, 300)
    : [];
  const transactions = Array.isArray(row.transactions)
    ? row.transactions.flatMap((item, index) => {
        if (!item || typeof item !== "object") return [];
        const operation = item as Record<string, unknown>;
        if (typeof operation.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(operation.date)) return [];
        if (typeof operation.amountCents !== "number" || !Number.isFinite(operation.amountCents)) return [];
        const kind: AgentKind = operation.kind === "income" || operation.kind === "transfer" ? operation.kind : "expense";
        return [{
          id: String(index),
          date: operation.date,
          amountCents: Math.round(operation.amountCents),
          kind,
          categoryId: typeof operation.categoryId === "string" ? operation.categoryId.slice(0, 80) : null,
          merchant: typeof operation.merchant === "string" ? operation.merchant.slice(0, 160) : "",
          currency: "EUR",
        } satisfies SpendingTransaction];
      }).slice(0, 4000)
    : [];
  const charges = Array.isArray(row.charges) ? chargesFromExpenses(row.charges.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const expense = item as OutlookExpense;
    if (typeof expense.expense_date !== "string") return [];
    return [expense];
  }).slice(0, 300)) : [];
  const openings: Record<string, number> = {};
  if (row.openings && typeof row.openings === "object") {
    for (const [month, cents] of Object.entries(row.openings as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}$/.test(month) && typeof cents === "number" && Number.isFinite(cents)) openings[month] = Math.round(cents);
    }
  }
  const budgets = Array.isArray(row.budgets) ? row.budgets.slice(0, 1_000).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const { categoryId, month, amountCents, active, forecast } = item as Record<string, unknown>;
    if (typeof categoryId !== "string" || typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month)
      || typeof amountCents !== "number" || !Number.isSafeInteger(amountCents) || amountCents < 0
      || active !== true || (forecast !== "variable" && forecast !== "fixed")) return [];
    return [{ categoryId: categoryId.slice(0, 80), month, amountCents, active, forecast } satisfies ForecastBudget];
  }) : [];
  return { transactions, charges, openings, categories, budgets, applySharedSettings: true };
}

function readSource(result: unknown): HistorySource | null {
  if (!result || typeof result !== "object") return null;
  const source = (result as { source?: unknown }).source;
  if (!source || typeof source !== "object") return null;
  const row = source as { from?: unknown; to?: unknown; categoryIds?: unknown };
  const from = typeof row.from === "string" ? row.from : null;
  const to = typeof row.to === "string" ? row.to : null;
  const categoryIds = Array.isArray(row.categoryIds) ? row.categoryIds.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 40) : [];
  if (!from && !to && categoryIds.length === 0) return null;
  return { from, to, categoryIds };
}

async function accountOperations(locale: "fr" | "en", accountId: string) {
  const supabase = await createCookieClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "auth" as const };
  const { data: categories, error: categoryError } = await supabase.from("categories").select("id, name, name_en, parent_id").eq("user_id", user.id);
  if (categoryError) return { error: "load" as const };
  const rows: {
    id: string;
    transaction_date: string;
    amount_cents: number;
    currency: string | null;
    kind: AgentKind;
    category_id: string | null;
    normalized_merchant: string;
    full_label: string;
    account_number: string | null;
    account_label: string | null;
  }[] = [];
  for (let from = 0; from < 8000; from += 1000) {
    const { data, error } = await supabase
      .from("transactions")
      .select("id, transaction_date, amount_cents, currency, kind, category_id, normalized_merchant, full_label, account_number, account_label")
      .eq("user_id", user.id)
      .gte("transaction_date", "2024-01-01")
      .order("transaction_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) return { error: "load" as const };
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const accountIds = rows.map((row) => accountKey(row.account_number, row.account_label));
  const scoped = accountId && accountIds.includes(accountId) ? rows.filter((row) => accountKey(row.account_number, row.account_label) === accountId) : rows;
  const named = (categories ?? []).map((category) => ({ id: category.id, name: category.name, nameEn: category.name_en ?? null, parentId: category.parent_id }));
  const [
    { data: expenses, error: expenseError },
    { data: openingRows, error: openingError },
    { data: budgetRows, error: budgetError },
  ] = await Promise.all([
    supabase.from("expenses").select("category_id, amount, currency, expense_type, active, expense_date, label, match_pattern").eq("user_id", user.id),
    supabase.from("month_opening_balances").select("month, amount_cents").eq("user_id", user.id),
    supabase.from("category_budgets").select("category_id, effective_month, amount_cents, active, forecast, currency").eq("user_id", user.id),
  ]);
  const openings: Record<string, number> = {};
  if (!openingError) {
    for (const opening of openingRows ?? []) openings[String(opening.month).slice(0, 7)] = Number(opening.amount_cents);
  }
  return {
    cacheUserId: expenseError || openingError || budgetError ? null : user.id,
    operations: operationsFromBank(scoped, categories ?? [], locale),
    outlook: budgetError ? null : {
      transactions: scoped.map((row, index) => ({
        id: String(index),
        date: row.transaction_date,
        amountCents: row.amount_cents,
        kind: row.kind,
        categoryId: row.category_id,
        merchant: `${row.normalized_merchant} ${row.full_label}`,
        currency: row.currency || "EUR",
      })),
      charges: chargesFromExpenses((expenses ?? []) as OutlookExpense[]),
      openings,
      categories: named,
      budgets: forecastBudgetsFromRows((budgetRows ?? []).filter((row) => row.currency === "EUR")),
      applySharedSettings: true,
    } satisfies OutlookContext,
    accountIds,
    accountLabel: new Set(scoped.map((row) => accountKey(row.account_number, row.account_label))).size === 1
      ? scoped[0]?.account_label?.trim() || null
      : null,
  };
}

function readAnswer(content: string) {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  const candidates = start >= 0 && end > start ? [trimmed, trimmed.slice(start, end + 1)] : [trimmed];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as { reply?: unknown; chart?: unknown; source?: unknown; estimate?: unknown };
      if (typeof parsed.reply === "string" && parsed.reply.trim()) {
        const chart = parsed.chart === "histogram" || parsed.chart === "bars" ? parsed.chart : "none";
        return { reply: parsed.reply, chart, source: typeof parsed.source === "string" ? parsed.source : null, estimate: parsed.estimate === true };
      }
    } catch {
      // The next candidate may be the JSON object inside the sentence.
    }
  }
  return { reply: content, chart: "none", source: null, estimate: false };
}

function replyHasDigit(value: string) {
  return /\d/.test(value);
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const locale = body?.locale === "fr" ? "fr" : "en";
  const discreet = body?.discreet === true;
  const paydayRule = readPaydayRule(body?.paydayRule);
  const monthStart = monthStartForRule(body?.monthStart === "calendar" ? "calendar" : "salary", paydayRule);
  const history = cleanAssistantHistory(body?.messages);
  const question = history.filter((message) => message.role === "user").at(-1)?.content ?? "";
  const prior = history.slice(0, -1);
  // An immediate repeat adds no context unless the user rated the previous answer.
  while (prior.at(-2)?.role === "user" && prior.at(-2)?.content === question
    && prior.at(-1)?.role === "assistant" && !prior.at(-1)?.feedback) {
    prior.length -= 2;
  }
  if (!question) return NextResponse.json({ error: "empty" }, { status: 400 });

  const accountId = typeof body?.accountId === "string" ? body.accountId.slice(0, 160) : "";
  const defaultAccountId = typeof body?.defaultAccountId === "string" ? body.defaultAccountId.slice(0, 160) : "";
  const loaded = body?.source === "guest"
    ? { operations: cleanGuestOperations(body?.operations), outlook: cleanGuestOutlook(body?.outlook), accountIds: [] as string[], accountLabel: null, cacheUserId: null }
    : await accountOperations(locale, accountId);
  if ("error" in loaded && loaded.error === "auth") return NextResponse.json({ error: "auth" }, { status: 401 });
  if ("error" in loaded) return NextResponse.json({ error: "load" }, { status: 500 });

  const today = new Date().toISOString().slice(0, 10);
  const previousQuestion = prior.findLast((message) => message.role === "user")?.content ?? "";
  const requestedMonth = resolveAssistantMonth(question, previousQuestion, today);
  const ledger = buildLedger(loaded.operations, monthStart, today, paydayRule);
  if (loaded.outlook) {
    ledger.outlook = {
      ...loaded.outlook,
      applySharedSettings: body?.source === "guest" ? true : openingApplies(loaded.accountIds, accountId, defaultAccountId),
    };
  }
  if (ledger.operations.length === 0) {
    return NextResponse.json({
      reply: locale === "fr" ? "Aucune opération n'est disponible pour répondre." : "No operations are available to answer from.",
    });
  }

  const key = process.env.OPENAI_API_KEY;
  if (!key) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
  const endpoint = process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1/chat/completions";
  // Authenticate and reload the data before looking up an answer, so edits take effect immediately.
  const cacheKey = loaded.cacheUserId ? createHash("sha256").update(JSON.stringify([
    loaded.cacheUserId, accountId, loaded.accountLabel, today, locale, discreet, monthStart, paydayRule,
    prior, question, loaded.operations, ledger.outlook, model, endpoint,
  ])).digest("hex") : null;
  if (cacheKey) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return new NextResponse(cached.body, {
        headers: { ...privateResponseHeaders, "Server-Timing": 'assistant-cache;desc="hit"' },
      });
    }
    responseCache.delete(cacheKey);
  }

  const hidden = locale === "fr"
    ? "Le mode discret est actif, les montants restent masqués."
    : "Discreet mode is on, so the amounts stay hidden.";
  const system = [
    "You answer questions about one household's spending in Availo.",
    `Reply in ${locale === "fr" ? "French" : "English"} only.`,
    "Call a tool before stating any figure. Copy euros values exactly, with a € sign and two decimals. Do not invent an amount, an income, a budget, or a forecast.",
    "Distinguish posted spending, money received, the available balance now, and the projected balance at the end of the period. For a balance, upcoming charges, or expected spending, call period_outlook. Use currentEuros for money available now, forecastEuros for the expected closing balance, and the relevant charge field for spending still to come.",
    "For a category or merchant across several months, call spending_total and quote its euros field. Never add the sample operations yourself.",
    "You choose spending_total basis. Use income when the question is about money received. The default basis is spending.",
    `Income category names: ${incomeCatalog(ledger).join(", ")}.`,
    "For income, pass one of those names as query. The result lists matchedCategories and, for income, categories with their own averageEuros. Quote the category the question means. If the match is a different category, call the tool again with the right name. Quote averageEuros only when it covers the category you mean.",
    "Use the latest user message first. A follow-up changes only what the user specifies. For example, 'and in November?' keeps the previous category and measure, while 'and for groceries?' keeps the previous period and measure. A new standalone question starts a new subject. Honor explicit corrections from the user over any earlier answer.",
    `Category names: ${categoryCatalog(ledger).join(", ")}.`,
    "Everyday words can refer to a category or a merchant. Use the user's words or a clear synonym. If a tool finds no match, retry with a known category only when it clearly means the same thing. A failed match does not establish a zero total.",
    "If the conversation leaves two materially different interpretations of the measure, period, merchant, or category, ask one short question with the relevant choices. Do not call tools or report an amount until the user clarifies. For example, for 'est-ce que ça a augmenté ?' with no antecedent, ask which amount or category they want to compare.",
    "A period key is the salary month when the account uses salary periods. current is the period that contains today.",
    monthStart === "salary" ? "For one month of spending (such as fuel in November), use period with spending_total or find_operations, leaving from and to unset. Use from and to for explicit calendar dates, a calendar month requested by the user, or a range of months. When a funded period is used, describe it as a funded month and quote the overall euros field." : "",
    `Today is ${ledger.today}. The current period is ${ledger.current}.`,
    "For an unqualified month, use its most recent occurrence relative to today, except when the user explicitly established a year for this follow-up. Never infer the year from an earlier assistant answer. If the user is comparing several explicit years and a follow-up leaves the year unclear, ask which year.",
    requestedMonth ? `The latest user question explicitly narrows the request to month ${requestedMonth}. Preserve its subject from the conversation. Use exactly this month and year for the tool and the answer.` : "",
    assistantFeedbackContext(prior),
    "Start with a short, standalone direct answer on the first line. Put any explanation or markdown list on later lines. Wrap key amounts in **bold**.",
    "Reply with JSON only, with keys reply, chart, source, and estimate. Use histogram to compare months or periods, bars to compare categories or merchants, and none for a single amount. Do not invent chart values. Set source to the sourceRef from the tool result that supports the headline, or null if several incompatible scopes are needed. Set estimate to true for a forecast or expected spending, and false for posted amounts and the current balance. For a clarification, put only the question in reply and use chart none, source null, and estimate false.",
    discreet ? "Discreet mode is on. Do not include any digit, amount, percentage, or currency sign." : "",
  ].filter(Boolean).join(" ");

  const chartSource: ChartSources = { periods: [], breakdown: [], latest: null };
  const sources = new Map<string, {
    period: HistorySource;
    evidence: AssistantEvidence | null;
    forecast: string | null;
    outlook: boolean;
  }>();
  let latestSource: string | null = null;
  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...prior.map((message) => ({ role: message.role, content: message.content })),
    { role: "user", content: question },
  ];

  for (let step = 0; step < 5; step += 1) {
    const forceAnswer = step === 4;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages,
        ...(forceAnswer ? {} : { tools: TOOLS, tool_choice: "auto" }),
      }),
    });
    if (response.status === 429) return NextResponse.json({ error: "credit" }, { status: 429 });
    if (!response.ok) return NextResponse.json({ error: "unavailable" }, { status: 502 });
    const payload = await response.json();
    const message = payload.choices?.[0]?.message as { content?: string | null; tool_calls?: { id: string; function?: { name?: string; arguments?: string } }[] } | undefined;
    if (!message) return NextResponse.json({ error: "unavailable" }, { status: 502 });
    const calls = message.tool_calls ?? [];
    if (calls.length === 0 || forceAnswer) {
      const answer = readAnswer(message.content ?? "");
      const reply = formatAssistantReply(answer.reply);
      if (!reply) return NextResponse.json({ error: "unavailable" }, { status: 502 });
      const source = sources.get(answer.source ?? (sources.size === 1 ? latestSource ?? "" : ""));
      const estimate = source?.outlook === true && answer.estimate;
      const body = JSON.stringify({
        reply: discreet && replyHasDigit(reply) ? hidden : reply,
        chart: discreet ? null : assistantChart(answer.chart, chartSource),
        context: source ? { ...source.period, account: loaded.accountLabel } : null,
        evidence: source?.evidence ?? null,
        estimate,
        forecast: estimate ? source?.forecast ?? null : null,
      });
      if (cacheKey) {
        const now = Date.now();
        for (const [entryKey, entry] of responseCache) {
          if (entry.expiresAt <= now) responseCache.delete(entryKey);
        }
        if (responseCache.size >= responseCacheLimit && !responseCache.has(cacheKey)) {
          const oldest = responseCache.keys().next().value;
          if (oldest !== undefined) responseCache.delete(oldest);
        }
        responseCache.set(cacheKey, { body, expiresAt: now + responseCacheTtlMs });
      }
      return new NextResponse(body, {
        headers: { ...privateResponseHeaders, "Server-Timing": cacheKey ? 'assistant-cache;desc="miss"' : 'assistant-cache;desc="bypass"' },
      });
    }
    messages.push({ role: "assistant", content: message.content ?? null, tool_calls: calls });
    for (const call of calls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function?.arguments || "{}") as Record<string, unknown>;
      } catch {
        args = {};
      }
      const name = call.function?.name ?? "";
      args = assistantMonthArguments(name, args, requestedMonth, monthStart === "salary");
      const result = runAgentTool(ledger, name, args);
      const { evidence, ...toolResult } = result as typeof result & { evidence?: AssistantEvidence | null };
      const period = readSource(toolResult);
      if (period && "from" in toolResult && "to" in toolResult && typeof args.period !== "string") {
        period.from = typeof toolResult.from === "string" ? toolResult.from : period.from;
        period.to = typeof toolResult.to === "string" ? toolResult.to : period.to;
      }
      const sourceRef = period ? String(sources.size + 1) : null;
      if (period && sourceRef) {
        latestSource = sourceRef;
        sources.set(sourceRef, {
          period,
          evidence: evidence ?? null,
          outlook: name === "period_outlook",
          forecast: name === "period_outlook" && "current" in toolResult && toolResult.current === true ? period.from : null,
        });
      }
      collectChartSource(name, toolResult, chartSource);
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify({ ...toolResult, sourceRef }),
      });
    }
  }

  return NextResponse.json({ error: "unavailable" }, { status: 502 });
}
