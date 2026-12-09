import { useLocale } from "@/contexts/LocaleContext";
import type { BudgetHistoricalAverage } from "@/lib/finance/spending";
import { formatMoney } from "@/lib/i18n/messages";

export function BudgetAverageLabel({ average }: { average: BudgetHistoricalAverage | null }) {
  const { locale, t } = useLocale();
  return (
    <span className="mt-1 block text-xs text-gray-600 dark:text-gray-300">
      {average
        ? t("budgetHistoricalAverage", {
            amount: formatMoney(average.cents, locale),
            period: new Intl.NumberFormat(locale, { style: "unit", unit: "month", unitDisplay: "long" }).format(average.months),
          })
        : t("budgetHistoricalAverageUnavailable")}
    </span>
  );
}
