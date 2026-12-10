import { describe, expect, it } from "vitest";
import { buildLedger, runAgentTool, type AgentOperation } from "./spendingAgent";

const operations: AgentOperation[] = [
  { date: "2026-11-26", amountCents: 275854, kind: "income", salary: true, category: "Salaire", merchant: "Kingfisher" },
  { date: "2026-12-02", amountCents: -34330, kind: "expense", salary: false, category: "Restaurants", merchant: "Brasserie" },
  { date: "2026-12-03", amountCents: -540, kind: "expense", salary: false, category: "Restaurants", merchant: "Au Bureau" },
  { date: "2026-12-04", amountCents: -42845, kind: "expense", salary: false, category: "Crédit conso", merchant: "Cofidis" },
  { date: "2026-10-27", amountCents: 270000, kind: "income", salary: true, category: "Salaire", merchant: "Kingfisher" },
  { date: "2026-11-02", amountCents: -20000, kind: "expense", salary: false, category: "Alimentation", merchant: "Carrefour" },
];

function ledger() {
  return buildLedger(operations, "salary", "2026-12-05");
}

describe("spending agent", () => {
  it("keeps the total, monthly bucket and evidence on the same side of payday", () => {
    const fuel = { kind: "expense" as const, salary: false, category: "Fuel", merchant: "Station" };
    const books = buildLedger([
      { ...fuel, id: "october", date: "2026-10-28", amountCents: -4000 },
      { ...fuel, id: "november", date: "2026-11-20", amountCents: -15041 },
      { ...fuel, id: "payday", date: "2026-11-26", amountCents: -2229 },
      ...operations.filter((row) => row.salary),
    ], "salary", "2026-12-05");

    expect(runAgentTool(books, "spending_total", { query: "fuel", period: "2026-11" })).toMatchObject({
      euros: "190.41",
      months: [{ period: "2026-11", euros: "190.41" }],
      evidence: { ids: ["october", "november"] },
    });
    expect(runAgentTool(books, "spending_total", { query: "fuel", from: "2026-11", to: "2026-11" })).toMatchObject({
      euros: "172.70",
      months: [{ period: "2026-11", euros: "172.70" }],
      evidence: { ids: ["november", "payday"] },
    });
  });
  it("carries a merchant search into history without changing the evidence", () => {
    const groceries = buildLedger([
      { id: "lidl", date: "2026-11-02", amountCents: -1234, kind: "expense", salary: false, category: "Alimentation", merchant: "Lidl Mouscron" },
      { id: "other", date: "2026-11-03", amountCents: -2345, kind: "expense", salary: false, category: "Alimentation", merchant: "Carrefour" },
    ], "calendar", "2026-12-05");

    expect(runAgentTool(groceries, "spending_total", { query: " Lidl ", from: "2026-11", to: "2026-11" })).toMatchObject({
      euros: "12.34",
      source: { from: "2026-11", to: "2026-11" },
      evidence: { ids: ["lidl"], merchantQuery: "Lidl" },
    });
    const categorySearch = runAgentTool(groceries, "find_operations", { query: "Alimentation" });
    expect(categorySearch).toMatchObject({ evidence: { ids: ["lidl", "other"] } });
    expect(categorySearch).not.toHaveProperty("evidence.merchantQuery");
  });
  it("answers the current period from posted operations", () => {
    const detail = runAgentTool(ledger(), "period_detail", { period: "current" }) as {
      period: string;
      spentEuros: string;
      expenseCount: number;
      categories: { name: string; euros: string; count: number }[];
    };
    expect(detail.period).toBe("2026-12");
    expect(detail.spentEuros).toBe("777.15");
    expect(detail.expenseCount).toBe(3);
    expect(detail.categories[0]).toMatchObject({ name: "Crédit conso", euros: "428.45", count: 1 });
    expect(detail.categories.find((category) => category.name === "Restaurants")).toMatchObject({ euros: "348.70", count: 2 });
  });

  it("compares with the previous salary period", () => {
    const detail = runAgentTool(ledger(), "period_detail", { period: "previous" }) as { period: string; spentEuros: string };
    expect(detail.period).toBe("2026-11");
    expect(detail.spentEuros).toBe("200.00");
  });

  it("totals a category from a calendar month through today", () => {
    const tobacco: AgentOperation[] = [
      { date: "2026-05-20", amountCents: -10000, kind: "expense", salary: false, category: "Tabac", merchant: "Tabac Presse" },
      ...Array.from({ length: 14 }, (_, index) => ({
        date: `2026-06-${String(index + 1).padStart(2, "0")}`,
        amountCents: -1000,
        kind: "expense" as const,
        salary: false,
        category: "Tabac",
        merchant: "Tabac Presse",
      })),
      { date: "2026-12-02", amountCents: -3390, kind: "expense", salary: false, category: "Tabac", merchant: "Tabac Presse" },
    ];
    const total = runAgentTool(buildLedger(tobacco, "salary", "2026-12-05"), "spending_total", { query: "tabac", from: "2026-06" }) as { euros: string; count: number };
    expect(total.count).toBe(15);
    expect(total.euros).toBe("173.90");
    expect(total).toMatchObject({ months: [{ period: "2026-06", euros: "140.00" }, { period: "2026-12", euros: "33.90" }] });
  });

  it("asks for a real category name when the word is not one", () => {
    const ledger = buildLedger([
      { date: "2026-07-02", amountCents: -6840, kind: "expense", salary: false, category: "Supermarché", group: "Alimentation", merchant: "Carrefour" },
    ], "salary", "2026-12-05");
    const unknown = runAgentTool(ledger, "spending_total", { query: "courses", from: "2026-06" }) as { categories: string[] };
    expect(unknown.categories).toContain("Alimentation");
    const total = runAgentTool(ledger, "spending_total", { query: "Alimentation", from: "2026-06" }) as { euros: string; count: number };
    expect(total.count).toBe(1);
    expect(total.euros).toBe("68.40");
  });

  it("totals income when the model asks for it", () => {
    const spending = runAgentTool(ledger(), "spending_total", { query: "salaire", from: "2026-06" }) as { euros: string; averageEuros?: string };
    expect(spending.euros).toBe("0.00");
    expect(spending.averageEuros).toBeUndefined();
    const income = runAgentTool(ledger(), "spending_total", { query: "salaire", from: "2026-06", basis: "income" }) as {
      euros: string;
      averageEuros: string;
      count: number;
      matchedCategories: string[];
      categories: { name: string; euros: string; count: number; averageEuros: string }[];
      months: { period: string; euros: string }[];
    };
    expect(income.count).toBe(2);
    expect(income.euros).toBe("5458.54");
    expect(income.averageEuros).toBe("2729.27");
    expect(income.matchedCategories).toContain("Salaire");
    expect(income.categories).toEqual([{ name: "Salaire", euros: "5458.54", count: 2, averageEuros: "2729.27" }]);
    expect(income.months).toEqual([
      { period: "2026-10", euros: "2700.00" },
      { period: "2026-11", euros: "2758.54" },
    ]);
  });

  it("finds a merchant without inventing extra operations", () => {
    const found = runAgentTool(ledger(), "find_operations", { query: "bureau" }) as { count: number; operations: { merchant: string; euros: string }[] };
    expect(found.count).toBe(1);
    expect(found.operations[0]).toMatchObject({ merchant: "Au Bureau", euros: "-5.40" });
  });

  it("keeps the category ids behind a total so the answer can link to them", () => {
    const books = buildLedger([
      { date: "2026-12-02", amountCents: -1000, kind: "expense", salary: false, category: "Restaurants", categoryId: "restaurants", merchant: "Brasserie" },
    ], "salary", "2026-12-06");
    const total = runAgentTool(books, "spending_total", { query: "restaurants", from: "2026-12" }) as { source: { from: string; categoryIds: string[] } };
    expect(total.source).toEqual({ from: "2026-12", to: "2026-12", categoryIds: ["restaurants"] });
  });

  it("links only the operations counted in a merchant total, including refunds", () => {
    const operation = { date: "2026-12-02", kind: "expense" as const, salary: false, category: "Restaurants", categoryId: "restaurants" };
    const books = buildLedger([
      { ...operation, id: "payment", amountCents: -1500, merchant: "Brasserie" },
      { ...operation, id: "refund", date: "2026-12-04", amountCents: 500, merchant: "Brasserie" },
      { ...operation, id: "other-merchant", amountCents: -1000, merchant: "Pizzeria" },
      { ...operation, id: "outside-range", date: "2026-12-05", amountCents: -2000, merchant: "Brasserie" },
    ], "calendar", "2026-12-06");
    const total = runAgentTool(books, "spending_total", { query: "brasserie", from: "2026-12-02", to: "2026-12-04" });
    expect(total).toMatchObject({
      euros: "10.00",
      evidence: { ids: ["payment", "refund"], start: "2026-12-02", end: "2026-12-04" },
    });
  });

  it("quotes the same forecast as the home balance", () => {
    const books = buildLedger([], "calendar", "2026-12-06");
    books.outlook = {
      applySharedSettings: true,
      openings: { "2026-12": -70000 },
      categories: [],
      charges: [],
      transactions: [
        { id: "1", date: "2026-12-02", amountCents: 100000, kind: "income", categoryId: null, merchant: "Pay", currency: "EUR" },
      ],
    };
    const outlook = runAgentTool(books, "period_outlook", { period: "current" }) as { currentEuros: string; forecastEuros: string; period: string };
    expect(outlook.period).toBe("2026-12");
    expect(outlook.currentEuros).toBe("300.00");
    expect(outlook.forecastEuros).toBe("300.00");
  });
});
