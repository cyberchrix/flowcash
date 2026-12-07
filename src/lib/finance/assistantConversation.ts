export type AssistantFeedback = "up" | "down";

export type AssistantMessage = {
  role: "user" | "assistant";
  content: string;
  feedback?: AssistantFeedback;
};

export function cleanAssistantHistory(value: unknown): AssistantMessage[] {
  if (!Array.isArray(value)) return [];
  const messages: AssistantMessage[] = [];
  for (const item of value.slice(-8)) {
    if (!item || typeof item !== "object") continue;
    const message = item as { role?: unknown; content?: unknown; feedback?: unknown };
    if ((message.role !== "user" && message.role !== "assistant") || typeof message.content !== "string") continue;
    const content = (message.role === "assistant"
      ? message.content.replace(/\r\n/g, "\n").replace(/[^\S\n]+/g, " ")
      : message.content.replace(/\s+/g, " ")
    ).trim().slice(0, 2000);
    if (!content) continue;
    const feedback = message.role === "assistant" && (message.feedback === "up" || message.feedback === "down")
      ? message.feedback
      : undefined;
    messages.push({ role: message.role, content, feedback });
  }
  return messages;
}

export function assistantFeedbackContext(prior: AssistantMessage[]) {
  const rated = prior.flatMap((message, index) => {
    if (message.role !== "assistant" || !message.feedback) return [];
    return [`message ${index + 1}: ${message.feedback === "up" ? "helpful" : "not helpful"}`];
  });
  return rated.length > 0
    ? `User feedback on earlier assistant replies, numbered in the dialogue below: ${rated.join(", ")}. For related follow-ups, retain useful approaches and reconsider the interpretation or presentation of replies rated not helpful. A rating does not verify or contradict any financial fact. Use the tools as usual.`
    : "";
}
