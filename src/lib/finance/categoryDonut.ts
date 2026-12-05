export type DonutInput = { id: string; amountCents: number; count: number };

export type DonutSlice = {
  id: string;
  amountCents: number;
  count: number;
  share: number;
  categoryIds: string[];
};

export function categoryDonut(entries: DonutInput[]) {
  const positive = entries
    .filter((entry) => entry.amountCents > 0)
    .sort((left, right) => right.amountCents - left.amountCents || left.id.localeCompare(right.id));
  const totalCents = positive.reduce((sum, entry) => sum + entry.amountCents, 0);
  if (totalCents <= 0) return { totalCents: 0, slices: [] as DonutSlice[], otherIds: [] as string[] };
  const top = positive.slice(0, 3);
  const rest = positive.slice(3);
  const slices: DonutSlice[] = top.map((entry) => ({
    id: entry.id,
    amountCents: entry.amountCents,
    count: entry.count,
    share: entry.amountCents / totalCents,
    categoryIds: [entry.id],
  }));
  const otherIds = rest.map((entry) => entry.id);
  if (rest.length > 0) {
    const amountCents = rest.reduce((sum, entry) => sum + entry.amountCents, 0);
    const count = rest.reduce((sum, entry) => sum + entry.count, 0);
    slices.push({ id: "others", amountCents, count, share: amountCents / totalCents, categoryIds: otherIds });
  }
  return { totalCents, slices, otherIds };
}
