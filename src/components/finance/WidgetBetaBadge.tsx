import { useLocale } from "@/contexts/LocaleContext";
import { WIDGET_CATALOG, type HomeWidget } from "@/lib/finance/homeWidgets";

export function WidgetBetaBadge({ widget }: { widget: HomeWidget }) {
  const { t } = useLocale();
  if (!WIDGET_CATALOG[widget].beta) return null;
  return (
    <span className="shrink-0 rounded-full bg-[#6D4AFF]/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#5935D6] dark:bg-[#A78BFA]/15 dark:text-[#DDD1FF]">
      {t("widgetBeta")}
    </span>
  );
}
