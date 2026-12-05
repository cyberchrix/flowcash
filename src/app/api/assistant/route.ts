import { NextResponse } from "next/server";
import { createCookieClient } from "@/lib/supabase/server";
import { assistantChart, collectChartSource, type ChartSources } from "@/lib/finance/assistantChart";
import { formatAssistantReply } from "@/lib/finance/assistantReply";
import { AgentKind, AgentOperation, buildLedger, categoryCatalog, incomeCatalog, operationsFromBank, runAgentTool } from "@/lib/finance/spendingAgent";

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
      description: "Complete total for a category or merchant between two calendar dates. You choose basis: spending or income.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Word from the category or merchant, such as tabac" },
          basis: { type: "string", enum: ["spending", "income"], description: "spending is the default. Choose income for salary, pay, or other money received." },
          from: { type: "string", description: "Inclusive start, YYYY-MM or YYYY-MM-DD. YYYY-MM starts on the first day." },
          to: { type: "string", description: "Inclusive end, YYYY-MM or YYYY-MM-DD. Defaults to today." },
        },
        required: ["query", "from"],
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
];

type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: unknown;
  tool_call_id?: string;
};

function cleanHistory(value: unknown): { role: "user" | "assistant"; content: string }[] {
  if (!Array.isArray(value)) return [];
  const messages: { role: "user" | "assistant"; content: string }[] = [];
  for (const item of value.slice(-8)) {
    if (!item || typeof item !== "object") continue;
    const message = item as { role?: unknown; content?: unknown };
    if ((message.role !== "user" && message.role !== "assistant") || typeof message.content !== "string") continue;
    const content = (message.role === "assistant"
      ? message.content.replace(/\r\n/g, "\n").replace(/[^\S\n]+/g, " ")
      : message.content.replace(/\s+/g, " ")
    ).trim().slice(0, 2000);
    if (!content) continue;
    messages.push({ role: message.role, content });
  }
  return messages;
}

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
      date: row.date,
      amountCents: Math.round(row.amountCents),
      kind,
      salary: row.salary === true,
      category: typeof row.category === "string" ? row.category.slice(0, 80) : "Uncategorized",
      group: typeof row.group === "string" ? row.group.slice(0, 80) : "",
      merchant: typeof row.merchant === "string" ? row.merchant.slice(0, 80) : "",
    });
  }
  return operations;
}

async function accountOperations(locale: "fr" | "en") {
  const supabase = await createCookieClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "auth" as const };
  const { data: categories, error: categoryError } = await supabase.from("categories").select("id, name, name_en, parent_id").eq("user_id", user.id);
  if (categoryError) return { error: "load" as const };
  const rows = [];
  for (let from = 0; from < 8000; from += 1000) {
    const { data, error } = await supabase
      .from("transactions")
      .select("transaction_date, amount_cents, kind, category_id, normalized_merchant, full_label")
      .eq("user_id", user.id)
      .gte("transaction_date", "2024-01-01")
      .order("transaction_date", { ascending: true })
      .range(from, from + 999);
    if (error) return { error: "load" as const };
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return { operations: operationsFromBank(rows, categories ?? [], locale) };
}

function readAnswer(content: string) {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  const candidates = start >= 0 && end > start ? [trimmed, trimmed.slice(start, end + 1)] : [trimmed];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as { reply?: unknown; chart?: unknown };
      if (typeof parsed.reply === "string" && parsed.reply.trim()) {
        const chart = parsed.chart === "histogram" || parsed.chart === "bars" ? parsed.chart : "none";
        return { reply: parsed.reply, chart };
      }
    } catch {
      // The next candidate may be the JSON object inside the sentence.
    }
  }
  return { reply: content, chart: "none" };
}

function replyHasDigit(value: string) {
  return /\d/.test(value);
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const locale = body?.locale === "fr" ? "fr" : "en";
  const discreet = body?.discreet === true;
  const monthStart = body?.monthStart === "calendar" ? "calendar" : "salary";
  const history = cleanHistory(body?.messages);
  const question = history.filter((message) => message.role === "user").at(-1)?.content ?? "";
  const prior = history.slice(0, -1);
  if (!question) return NextResponse.json({ error: "empty" }, { status: 400 });

  const loaded = body?.source === "guest"
    ? { operations: cleanGuestOperations(body?.operations) }
    : await accountOperations(locale);
  if ("error" in loaded && loaded.error === "auth") return NextResponse.json({ error: "auth" }, { status: 401 });
  if ("error" in loaded) return NextResponse.json({ error: "load" }, { status: 500 });

  const today = new Date().toISOString().slice(0, 10);
  const ledger = buildLedger(loaded.operations, monthStart, today);
  if (ledger.operations.length === 0) {
    return NextResponse.json({
      reply: locale === "fr" ? "Aucune opération n'est disponible pour répondre." : "No operations are available to answer from.",
    });
  }

  const key = process.env.OPENAI_API_KEY;
  if (!key) return NextResponse.json({ error: "unavailable" }, { status: 503 });

  const hidden = locale === "fr"
    ? "Le mode discret est actif, les montants restent masqués."
    : "Discreet mode is on, so the amounts stay hidden.";
  const system = [
    "You answer questions about one household's spending in Availo.",
    `Reply in ${locale === "fr" ? "French" : "English"} only.`,
    "Call a tool before stating any figure. Copy euros values exactly, with a € sign and two decimals. Do not invent an amount, an income, or a budget.",
    "For a category or merchant across several months, call spending_total and quote its euros field. Never add the sample operations yourself.",
    "You choose spending_total basis. Use income when the question is about money received. The default basis is spending.",
    `Income category names: ${incomeCatalog(ledger).join(", ")}.`,
    "For income, pass one of those names as query. The result lists matchedCategories and, for income, categories with their own averageEuros. Quote the category the question means. If the match is a different category, call the tool again with the right name. Quote averageEuros only when it covers the category you mean.",
    "A follow-up such as 'since June' keeps the subject of the previous question.",
    `Category names: ${categoryCatalog(ledger).join(", ")}.`,
    "The user may use everyday words that are not in that list. Pass query as the category name they mean. If a tool returns no matching category, call it again with one name from the list it returns. Do not answer that nothing was spent until a category name matches.",
    "A period key is the salary month when the account uses salary periods. current is the period that contains today.",
    `Today is ${ledger.today}. The current period is ${ledger.current}.`,
    "Keep the answer short. When there are several items, put them in a markdown list, one item per line, and wrap each amount in **bold**.",
    "After the tools, reply with JSON only: {\"reply\":\"the markdown answer\",\"chart\":\"histogram\"|\"bars\"|\"none\"}. Use histogram to compare months or periods, bars to compare categories or merchants, and none for a single amount. Do not invent chart values.",
    discreet ? "Discreet mode is on. Do not include any digit, amount, percentage, or currency sign." : "",
  ].filter(Boolean).join(" ");

  const chartSource: ChartSources = { periods: [], breakdown: [], latest: null };
  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...prior.map((message) => ({ role: message.role, content: message.content })),
    { role: "user", content: question },
  ];

  for (let step = 0; step < 5; step += 1) {
    const forceAnswer = step === 4;
    const response = await fetch(process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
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
      return NextResponse.json({
        reply: discreet && replyHasDigit(reply) ? hidden : reply,
        chart: discreet ? null : assistantChart(answer.chart, chartSource),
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
      const result = runAgentTool(ledger, call.function?.name ?? "", args);
      collectChartSource(call.function?.name ?? "", result, chartSource);
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }
  }

  return NextResponse.json({ error: "unavailable" }, { status: 502 });
}
