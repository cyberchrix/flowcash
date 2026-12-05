export function PeriodAlertCard({ title, message, alert }: { title: string; message: string; alert: boolean }) {
  return (
    <section className="rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]">
      <h2 className="text-[17px] font-semibold leading-snug tracking-tight text-gray-900 dark:text-white">{title}</h2>
      <p className={`mt-2 text-sm leading-relaxed ${alert ? "text-[#FF8A9B]" : "text-gray-600 dark:text-gray-300"}`}>{message}</p>
    </section>
  );
}
