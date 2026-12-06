export type HistorySource = {
  from: string | null;
  to: string | null;
  categoryIds: string[];
};

export function historyHref(source: HistorySource | null) {
  if (!source) return null;
  const from = source.from?.slice(0, 7) ?? "";
  const to = source.to?.slice(0, 7) ?? "";
  const categoryIds = source.categoryIds.filter((id) => id.length > 0);
  if (!from && !to && categoryIds.length === 0) return null;
  const params = new URLSearchParams();
  if (from && (!to || from === to)) params.set("month", from);
  else if (!from && to) params.set("month", to);
  else {
    if (from) params.set("from", from);
    if (to) params.set("to", to);
  }
  if (categoryIds.length === 1) params.set("category", categoryIds[0]);
  else if (categoryIds.length > 1) params.set("categories", categoryIds.join(","));
  return `/transactions?${params.toString()}`;
}


export type AssistantEvidence = {
  ids: string[];
  start: string;
  end: string;
};

const EVIDENCE_PREFIX = "availo.assistant-evidence.";

export function saveAssistantEvidence(userId: string, evidence: AssistantEvidence) {
  try {
    const key = crypto.randomUUID();
    sessionStorage.setItem(`${EVIDENCE_PREFIX}${userId}.${key}`, JSON.stringify(evidence));
    return `/transactions?assistant=${key}`;
  } catch {
    return null;
  }
}

export function readAssistantEvidence(userId: string, key: string): AssistantEvidence | null {
  if (!/^[a-f0-9-]{36}$/.test(key)) return null;
  try {
    const saved = sessionStorage.getItem(`${EVIDENCE_PREFIX}${userId}.${key}`);
    return saved ? JSON.parse(saved) as AssistantEvidence : null;
  } catch {
    return null;
  }
}

export const ASSISTANT_FORECAST_KEY = "availo.assistant-forecast";
