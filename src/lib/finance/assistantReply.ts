export type AssistantBlock =
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] };

export function formatAssistantReply(value: string) {
  return value
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[^\S\n]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 2000);
}

function inlineList(line: string) {
  const marks = [...line.matchAll(/(?:^|\s)(\d+)[.)]\s+/g)];
  if (marks.length < 2) return null;
  const intro = line.slice(0, marks[0].index).replace(/[:\s]+$/g, "").trim();
  const items = marks.map((mark, index) => {
    const start = (mark.index ?? 0) + mark[0].length;
    const end = marks[index + 1]?.index ?? line.length;
    return line.slice(start, end).trim();
  }).filter((item) => item.length > 0);
  return items.length >= 2 ? { intro, items } : null;
}

export function assistantBlocks(value: string): AssistantBlock[] {
  const blocks: AssistantBlock[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    blocks.push({ type: "list", ordered: list.ordered, items: list.items });
    list = null;
  };
  for (const line of formatAssistantReply(value).split("\n")) {
    if (!line) {
      flush();
      continue;
    }
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    const bullet = line.match(/^[-*•]\s+(.+)$/);
    if (numbered || bullet) {
      const ordered = Boolean(numbered);
      if (!list || list.ordered !== ordered) flush();
      list = list ?? { ordered, items: [] };
      list.items.push((numbered ?? bullet)?.[1] ?? "");
      continue;
    }
    const embedded = inlineList(line);
    if (embedded) {
      flush();
      if (embedded.intro) blocks.push({ type: "paragraph", text: embedded.intro });
      blocks.push({ type: "list", ordered: true, items: embedded.items });
      continue;
    }
    flush();
    blocks.push({ type: "paragraph", text: line });
  }
  flush();
  return blocks;
}

export function assistantReplyPlainText(value: string) {
  return assistantBlocks(value).map((block) =>
    block.type === "paragraph" ? block.text : block.items.map((item, index) =>
      `${block.ordered ? `${index + 1}.` : "•"} ${item}`
    ).join("\n")
  ).join("\n\n").replace(/\*\*([^*]+)\*\*/g, "$1");
}
