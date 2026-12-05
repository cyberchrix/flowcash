export function MonthLedgerCard({
  title,
  columns,
  rows,
  total,
  highlights,
  money,
}: {
  title: string;
  columns: [string, string, string, string];
  rows: { month: string; incomeCents: number; spentCents: number; netCents: number }[];
  total: { netCents: number; label: string };
  highlights: { label: string; value: string; tone: "positive" | "negative" | "neutral" }[];
  money: (cents: number) => string;
}) {
  const tone = (cents: number) => (cents < 0 ? "text-[#FF8A9B]" : "text-[#34D399]");
  return (
    <section className="rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]">
      <h2 className="text-[17px] font-semibold leading-snug tracking-tight text-gray-900 dark:text-white">{title}</h2>
      <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1 overflow-x-auto">
          <table className="w-full min-w-[22rem] border-separate border-spacing-0 text-left text-sm">
            <thead>
              <tr className="text-xs text-gray-500">
                {columns.map((column) => (
                  <th key={column} className="px-2 py-2 font-medium first:pl-0 last:pr-0 last:text-right">{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.month}>
                  <th className="border-t border-gray-100 px-2 py-2 pl-0 text-left font-medium capitalize text-gray-900 dark:border-white/5 dark:text-white">{row.month}</th>
                  <td className="border-t border-gray-100 px-2 py-2 text-right tabular-nums text-gray-700 dark:border-white/5 dark:text-gray-200">{money(row.incomeCents)}</td>
                  <td className={`border-t border-gray-100 px-2 py-2 text-right tabular-nums dark:border-white/5 ${row.spentCents > 0 ? "text-[#FF8A9B]" : "text-gray-700 dark:text-gray-200"}`}>{money(-row.spentCents)}</td>
                  <td className={`border-t border-gray-100 px-2 py-2 pr-0 text-right font-semibold tabular-nums dark:border-white/5 ${tone(row.netCents)}`}>{money(row.netCents)}</td>
                </tr>
              ))}
              <tr>
                <th className="border-t border-gray-200 px-2 pt-4 pb-2 pl-0 text-right align-middle text-xs font-semibold uppercase tracking-wide text-gray-900 dark:border-white/10 dark:text-white" colSpan={3}>{total.label}</th>
                <td className="border-t border-gray-200 px-2 pt-4 pb-2 text-right align-middle dark:border-white/10">
                  <span className={`inline-block rounded-lg px-3 py-1.5 font-semibold tabular-nums ${total.netCents < 0 ? "bg-[#FF8A9B]/10 text-[#FF8A9B]" : "bg-[#34D399]/10 text-[#34D399]"}`}>{money(total.netCents)}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:w-56 lg:grid-cols-1">
          {highlights.map((item) => (
            <div key={item.label} className="rounded-2xl bg-gray-100 px-3 py-3 dark:bg-[#23262F]">
              <p className="text-xs text-gray-500">{item.label}</p>
              <p className={`mt-1 text-sm font-semibold leading-snug ${item.tone === "negative" ? "text-[#FF8A9B]" : item.tone === "positive" ? "text-[#34D399]" : "text-gray-900 dark:text-white"}`}>{item.value}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
