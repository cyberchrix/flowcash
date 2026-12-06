import { ChevronRightIcon } from "@heroicons/react/24/outline";

export function PeriodAlertCard({ title, message, alert, shortfall }: {
  title: string;
  message: string;
  alert: boolean;
  shortfall?: {
    amount: string;
    date: string;
    chargesTitle: string;
    charges: { id: string; label: string; amount: string }[];
    action: string;
    onOpen: () => void;
  };
}) {
  return (
    <section className="rounded-[28px] border border-gray-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#17191F]">
      <h2 className="text-[17px] font-semibold leading-snug tracking-tight text-gray-900 dark:text-white">{title}</h2>
      {shortfall ? (
        <>
          <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-[#A2185C] dark:text-[#FF8A9B]">{shortfall.amount}</p>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{shortfall.date}</p>
          {alert && <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{message}</p>}
          {shortfall.charges.length > 0 && (
            <div className="mt-3 border-t border-gray-200 pt-3 text-sm dark:border-white/10">
              <h3 className="font-medium text-gray-900 dark:text-white">{shortfall.chargesTitle}</h3>
              <ul className="mt-2 space-y-1 text-gray-600 dark:text-gray-300">
                {shortfall.charges.map((charge) => (
                  <li key={charge.id} className="flex justify-between gap-3">
                    <span>{charge.label}</span>
                    <span className="shrink-0 tabular-nums">{charge.amount}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button type="button" aria-haspopup="dialog" onClick={shortfall.onOpen} className="mt-2 flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-semibold text-[#A2185C] hover:underline dark:text-[#FF74B1]">
            {shortfall.action}
            <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
          </button>
        </>
      ) : (
        <p className={`mt-2 text-sm leading-relaxed ${alert ? "text-[#FF8A9B]" : "text-gray-600 dark:text-gray-300"}`}>{message}</p>
      )}
    </section>
  );
}
