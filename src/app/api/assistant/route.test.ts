import { afterEach, expect, it, vi } from "vitest";
import { createCookieClient } from "@/lib/supabase/server";
import { POST } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createCookieClient: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("reuses replies only for the same authenticated user and current inputs", async () => {
  let userId = "test-user-1";
  let amount = -1234;
  let budgetCents = 1_000;
  const rows = () => [{
    id: "operation-1",
    transaction_date: "2026-01-03",
    amount_cents: amount,
    kind: "expense",
    category_id: null,
    normalized_merchant: "test",
    full_label: "Test merchant",
    account_number: null,
    account_label: null,
  }];
  const transactions = {
    gte: () => transactions,
    order: () => transactions,
    range: async () => ({ data: rows(), error: null }),
  };
  vi.mocked(createCookieClient).mockImplementation(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: userId } } }) },
    from: (table: string) => ({
      select: () => ({
        eq: () => table === "transactions" ? transactions : Promise.resolve({
          data: table === "category_budgets" ? [{
            category_id: "restaurants", effective_month: "2026-01-01", amount_cents: budgetCents,
            active: true, forecast: "variable", currency: "EUR",
          }] : [],
          error: null,
        }),
      }),
    }),
  }) as unknown as Awaited<ReturnType<typeof createCookieClient>>);
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  const fetchModel = vi.fn(async () => Response.json({
    choices: [{ message: { content: JSON.stringify({ reply: "Which period?" }) } }],
  }));
  vi.stubGlobal("fetch", fetchModel);

  const question = { role: "user", content: "How much did I spend?" };
  const answer = { role: "assistant", content: "Which period?" };
  const ask = (discreet = false, messages = [question]) => POST(new Request("http://localhost/api/assistant", {
    method: "POST",
    body: JSON.stringify({ discreet, messages }),
  }));

  expect((await ask()).status).toBe(200);
  const repeated = [question, answer, question];
  const cached = await ask(false, repeated);
  expect(await cached.json()).toMatchObject({ reply: "Which period?" });
  expect(cached.headers.get("Cache-Control")).toBe("private, no-store");
  expect(cached.headers.get("Server-Timing")).toBe('assistant-cache;desc="hit"');
  expect(fetchModel).toHaveBeenCalledTimes(1);

  amount = -4321;
  await ask(false, repeated);
  await ask(true);
  userId = "test-user-2";
  await ask();
  const ratedAnswer = { ...answer, feedback: "down" };
  await ask(false, [question, ratedAnswer, question]);
  expect(fetchModel).toHaveBeenCalledTimes(5);
  budgetCents = 2_000;
  await ask();
  expect(fetchModel).toHaveBeenCalledTimes(6);
});
