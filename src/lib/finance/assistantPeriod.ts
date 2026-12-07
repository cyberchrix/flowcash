const MONTHS = [
  ["janvier", "january"],
  ["fevrier", "february"],
  ["mars", "march"],
  ["avril", "april"],
  ["mai", "may"],
  ["juin", "june"],
  ["juillet", "july"],
  ["aout", "august"],
  ["septembre", "september"],
  ["octobre", "october"],
  ["novembre", "november"],
  ["decembre", "december"],
];

export function resolveAssistantMonth(question: string, previousQuestion: string, today: string) {
  const plain = question.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
  const match = /^(?:(et|and)\s+)?(?:(?:en|pour|in|for)\s+)?([a-z]+)(?:\s+(20\d{2}))?\s*[?!.]*$/.exec(plain);
  if (!match) return null;
  const month = MONTHS.findIndex((names) => names.includes(match[2])) + 1;
  if (!month) return null;
  const previousYears = match[1]
    ? [...new Set(previousQuestion.match(/\b20\d{2}\b(?!\s*[€$])/g) ?? [])]
    : [];
  if (!match[3] && previousYears.length > 1) return null;
  const [year, currentMonth] = today.split("-").map(Number);
  const resolvedYear = match[3] ?? previousYears[0] ?? String(month > currentMonth ? year - 1 : year);
  return `${resolvedYear}-${String(month).padStart(2, "0")}`;
}

export function assistantMonthArguments(name: string, args: Record<string, unknown>, month: string | null, useSalaryPeriod = false) {
  if (!month) return args;
  if (name === "spending_total" || name === "find_operations") {
    const resolved = { ...args };
    delete resolved.period;
    delete resolved.from;
    delete resolved.to;
    return useSalaryPeriod && args.basis !== "income"
      ? { ...resolved, period: month }
      : { ...resolved, from: month, to: month };
  }
  if (name === "period_detail" || name === "top_merchants" || name === "period_outlook") {
    return { ...args, period: month };
  }
  return args;
}
