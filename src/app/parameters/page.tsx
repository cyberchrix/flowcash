"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { DevicePinSettings } from "@/components/DevicePinSettings";
import { openWelcomeTour } from "@/components/WelcomeTour";
import { isGuestUser } from "@/lib/guest/session";
import { LoadingScreen } from "@/components/LoadingScreen";
import { BottomNav } from "@/components/BottomNav";
import { useAuth } from "@/hooks/useAuth";
import { getUserSettings, loadHomeWidgets, loadMonthStart, saveHomeWidgets, saveMonthStart, storedHomeLayout, updateUserSettings } from "@/lib/supabase/settings";
import { discreetAmounts, HIDDEN_AMOUNT } from "@/lib/discreet";
import { WIDGET_CATALOG, HomeLayout, HomeWidget, WidgetBoard } from "@/lib/finance/homeWidgets";
import { WidgetBetaBadge } from "@/components/finance/WidgetBetaBadge";
import { MonthStart, readPaydayRule, type PaydayRule } from "@/lib/finance/salaryPeriod";
import { accountPaydayRule, saveAccountPaydayRule } from "@/lib/finance/accountPayday";
import { accountChoiceKey, accountKey, accountName, collectAccounts, knownAccounts, rememberAccounts } from "@/lib/finance/accounts";
import { formatISODate, shiftAnchor } from "@/lib/finance/period";
import { getTransactions, invalidateTransactionSync } from "@/lib/supabase/transactions";
import { getCategories, createCategory, deleteCategory, resetCategoryCatalog, updateCategory } from "@/lib/supabase/categories";
import { invalidateBudgetCache } from "@/lib/finance/budgetCache";
import { TrashIcon, PlusIcon, PencilIcon, CheckIcon, XMarkIcon, ChevronDownIcon, ChevronRightIcon, Bars3Icon, MagnifyingGlassIcon, CalendarDaysIcon } from "@heroicons/react/24/outline";
import { ColorPicker } from "@/components/ColorPicker";
import { useTheme } from "@/contexts/ThemeContext";
import { useToast } from "@/contexts/ToastContext";
import { useLocale } from "@/contexts/LocaleContext";
import { useDiscreet } from "@/hooks/useDiscreet";
import {
  isPushSupported,
  getPushSubscription,
  PushSubscriptionError,
  showTestNotification,
  subscribeToPush,
  unsubscribeFromPush,
} from "@/lib/push";
import { categoryBankLabel, categoryDisplayName } from "@/lib/transactions/categoryNames";

// Force dynamic rendering
export const dynamic = 'force-dynamic';

const currencies = [
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "USD", symbol: "$", name: "US Dollar" },
  { code: "GBP", symbol: "£", name: "British Pound" },
];

type CategoryItem = { id: string; name: string; nameEn: string | null; nameFr: string | null; color: string; parentId: string | null };

function categoryForest(categories: CategoryItem[]) {
  const ids = new Set(categories.map((category) => category.id));
  const byParent = new Map<string | null, CategoryItem[]>();
  for (const category of categories) {
    const parentId = category.parentId && ids.has(category.parentId) ? category.parentId : null;
    const list = byParent.get(parentId) ?? [];
    list.push(category);
    byParent.set(parentId, list);
  }
  for (const list of byParent.values()) {
    list.sort((left, right) => categoryDisplayName(left).localeCompare(categoryDisplayName(right), "en"));
  }
  return byParent;
}

function reorderTiles(order: HomeWidget[], from: number, to: number): HomeWidget[] {
  if (from === to) return order;
  const next = [...order];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

type TileDrag = {
  pointerId: number;
  index: number;
  over: number;
  startY: number;
  offsetY: number;
  pointerY: number;
  listTop: number;
  rowHeight: number;
  lifted: boolean;
};

function TileOrder({ layout, onChange }: { layout: WidgetBoard; onChange: (next: WidgetBoard) => void }) {
  const { t } = useLocale();
  const [order, setOrder] = useState(layout.order);
  const [drag, setDrag] = useState<TileDrag | null>(null);
  const orderRef = useRef(order);
  const layoutRef = useRef(layout);
  const listRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<TileDrag | null>(null);
  orderRef.current = order;
  layoutRef.current = layout;

  const updateDrag = (next: TileDrag | null) => {
    dragRef.current = next;
    setDrag(next);
  };

  useEffect(() => {
    if (!dragRef.current) setOrder(layout.order);
  }, [layout.order]);

  const finishRef = useRef(() => {});
  finishRef.current = () => {
    const current = dragRef.current;
    if (!current) return;
    updateDrag(null);
    if (!current.lifted || current.over === current.index) return;
    const next = reorderTiles(orderRef.current, current.index, current.over);
    setOrder(next);
    onChange({ ...layoutRef.current, order: next });
  };

  useEffect(() => {
    if (!drag) return;
    const end = (event: PointerEvent) => {
      if (dragRef.current?.pointerId !== event.pointerId) return;
      finishRef.current();
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [drag?.pointerId]);

  const step = (drag?.rowHeight ?? 0) + 8;

  return (
    <div ref={listRef} className="relative flex flex-col gap-2" style={drag?.lifted ? { paddingBottom: step } : undefined}>
      {order.map((id, index) => {
        const label = t(WIDGET_CATALOG[id].label);
        const shown = !layout.hidden.includes(id);
        const lifted = drag?.lifted === true && drag.index === index;
        const natural = drag?.lifted && index > drag.index ? index - 1 : index;
        const slotShift = drag?.lifted && !lifted && natural >= drag.over ? 1 : 0;
        return (
          <div
            key={id}
            className={`flex touch-none items-center gap-1 rounded-lg border border-gray-200 bg-white py-1 pr-2 dark:border-transparent dark:bg-white/2 ${lifted ? "z-50 cursor-grabbing shadow-xl ring-1 ring-black/10 dark:bg-[#2C303A] dark:ring-white/10" : "cursor-grab"}`}
            style={lifted
              ? { position: "absolute", top: drag.pointerY - drag.offsetY - drag.listTop, left: 0, right: 0, zIndex: 50, transform: "scale(1.02)" }
              : slotShift ? { transform: `translateY(${slotShift * step}px)`, transition: "transform 160ms ease" } : undefined}
            onPointerDown={(event) => {
              if (event.button !== 0 || dragRef.current || !listRef.current) return;
              const rect = event.currentTarget.getBoundingClientRect();
              updateDrag({
                pointerId: event.pointerId,
                index,
                over: index,
                startY: event.clientY,
                offsetY: event.clientY - rect.top,
                pointerY: event.clientY,
                listTop: listRef.current.getBoundingClientRect().top,
                rowHeight: rect.height,
                lifted: false,
              });
              try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* The pointer can already be gone. */ }
            }}
            onPointerMove={(event) => {
              const current = dragRef.current;
              if (!current || current.pointerId !== event.pointerId || !listRef.current) return;
              const lifted = current.lifted || Math.abs(event.clientY - current.startY) > 4;
              const listTop = listRef.current.getBoundingClientRect().top;
              const rowStep = current.rowHeight + 8;
              const center = event.clientY - current.offsetY + current.rowHeight / 2;
              const over = Math.max(0, Math.min(orderRef.current.length - 1, Math.floor((center - listTop) / rowStep)));
              updateDrag({ ...current, pointerY: event.clientY, listTop, lifted, over: lifted ? over : current.index });
            }}
            onPointerUp={(event) => {
              if (dragRef.current?.pointerId === event.pointerId) finishRef.current();
            }}
            onPointerCancel={(event) => {
              if (dragRef.current?.pointerId === event.pointerId) finishRef.current();
            }}
            onLostPointerCapture={(event) => {
              if (dragRef.current?.pointerId === event.pointerId) finishRef.current();
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            <button
              type="button"
              aria-label={t("dragTile")}
              aria-grabbed={lifted}
              className="rounded-md p-2 text-gray-400 dark:text-gray-300"
              onKeyDown={(event) => {
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                event.preventDefault();
                const nextIndex = index + (event.key === "ArrowUp" ? -1 : 1);
                if (nextIndex < 0 || nextIndex >= order.length) return;
                const next = reorderTiles(order, index, nextIndex);
                setOrder(next);
                onChange({ ...layout, order: next });
              }}
            >
              <Bars3Icon className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span title={label} className="min-w-0 truncate select-none text-sm font-medium text-gray-900 dark:text-gray-100">{label}</span>
              <WidgetBetaBadge widget={id} />
            </div>
            <div className="flex shrink-0 rounded-full bg-gray-100 p-0.5 dark:bg-black/30" onPointerDown={(event) => event.stopPropagation()}>
              {([false, true] as const).map((full) => {
                const selected = layout.wide.includes(id) === full;
                return (
                  <button
                    key={full ? "full" : "half"}
                    type="button"
                    aria-pressed={selected}
                    aria-label={t(full ? "widgetFull" : "widgetHalf")}
                    onClick={() => {
                      const wide = full
                        ? (layout.wide.includes(id) ? layout.wide : [...layout.wide, id])
                        : layout.wide.filter((item) => item !== id);
                      onChange({ ...layout, order, wide });
                    }}
                    className={`min-w-8 rounded-full px-2 py-1 text-xs font-semibold ${selected ? "bg-white text-gray-900 shadow-sm dark:bg-[#3A4150] dark:text-white" : "text-gray-500"}`}
                  >
                    {full ? "1" : "1/2"}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={shown}
              aria-label={label}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => {
                const hidden = shown
                  ? [...layout.hidden, id]
                  : layout.hidden.filter((hiddenId) => hiddenId !== id);
                onChange({ ...layout, order, hidden });
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 touch-manipulation items-center rounded-full transition-colors ${shown ? "bg-flow-primary" : "bg-gray-300 dark:bg-white/20"}`}
            >
              <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition ${shown ? "translate-x-5" : "translate-x-0.5"}`} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function SettingsSection({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <details id={id} name="availo-settings" className="group scroll-mt-3 rounded-[22px] border border-gray-200 bg-white dark:border-white/10 dark:bg-white/2">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-[22px] px-4 py-3 text-[15px] font-semibold text-gray-900 outline-offset-2 dark:text-white [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-gray-500 motion-safe:transition-transform group-open:rotate-180 dark:text-gray-400" />
      </summary>
      <div className="border-t border-gray-100 px-4 py-4 dark:border-white/10 sm:px-5">
        {children}
      </div>
    </details>
  );
}

export default function ParametersPage() {
  const { user, loading: authLoading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showSuccess, showError } = useToast();
  const { locale, setLocale, t } = useLocale();
  useDiscreet();
  const router = useRouter();
  const [salaryNet, setSalaryNet] = useState("");
  const [monthStart, setMonthStart] = useState<MonthStart>("salary");
  const [paydayAccounts, setPaydayAccounts] = useState<ReturnType<typeof knownAccounts>>([]);
  const [paydayAccount, setPaydayAccount] = useState("");
  const [paydayKind, setPaydayKind] = useState<PaydayRule["kind"] | "default">("default");
  const [paydayValue, setPaydayValue] = useState("");

  const editPayday = (userId: string, accountId: string) => {
    const rule = accountPaydayRule(userId, accountId);
    setPaydayAccount(accountId);
    setPaydayKind(rule?.kind ?? "default");
    setPaydayValue(rule && "value" in rule ? String(rule.value) : "");
  };
  const [widgetLayout, setWidgetLayout] = useState<HomeLayout>(() => storedHomeLayout());
  const [widgetPage, setWidgetPage] = useState<"synthesis" | "charts">("synthesis");
  const widgetSaveQueue = useRef(Promise.resolve());
  const [taxWithholdingRate, setTaxWithholdingRate] = useState("");
  const [selectedCurrency, setSelectedCurrency] = useState(currencies[0]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [categorySearch, setCategorySearch] = useState("");
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const categoryNameInput = useRef<HTMLInputElement>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryParentId, setNewCategoryParentId] = useState("");
  const [newCategoryColor, setNewCategoryColor] = useState("#6366F1");
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<string>>(new Set());
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);
  const [resettingCategories, setResettingCategories] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingEnglish, setEditingEnglish] = useState("");
  const [editingFrench, setEditingFrench] = useState("");
  const [newCategoryFrench, setNewCategoryFrench] = useState("");
  const [notifSupported, setNotifSupported] = useState(false);
  const [notifTesting, setNotifTesting] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifDenied, setNotifDenied] = useState(false);

  // Charger les paramètres actuels et les catégories
  useEffect(() => {
    const loadData = async () => {
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        const catalog = knownAccounts(user.id);
        const recent = catalog.length ? [] : await getTransactions(user.id, {
          start: shiftAnchor("month", formatISODate(new Date()), -3),
        }).catch(() => []);
        const accounts = catalog.length ? catalog : rememberAccounts(user.id, collectAccounts(recent.map((row) => ({
          accountId: accountKey(row.account_number, row.account_label),
          accountName: accountName(row.account_number, row.account_label),
          date: row.transaction_date,
        }))));
        setPaydayAccounts(accounts);
        const selected = localStorage.getItem(accountChoiceKey(user.id, "selected"));
        const accountId = accounts.find((account) => account.id === selected)?.id ?? accounts[0]?.id;
        if (accountId) editPayday(user.id, accountId);
        // Charger les paramètres
        const settings = await getUserSettings(user.id);
        if (settings) {
          setSalaryNet(settings.salary_net.toString());
          setMonthStart(await loadMonthStart(user.id));
          setWidgetLayout(await loadHomeWidgets(user.id));
          setTaxWithholdingRate(settings.tax_withholding_rate?.toString() || "");
          const currency = currencies.find(c => c.code === settings.currency) || currencies[0];
          setSelectedCurrency(currency);
        }

        // Charger les catégories
        const categoriesData = await getCategories(user.id);
        setCategories(categoriesData.map(cat => ({
          id: cat.id,
          name: cat.name,
          nameEn: cat.name_en ?? null,
          nameFr: cat.name_fr ?? null,
          color: cat.color,
          parentId: cat.parent_id ?? null,
        })));
      } catch (err) {
        console.error("Error loading data:", err);
        setError("Error loading settings");
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [user]);

  // Rediriger vers /auth si l'utilisateur n'est pas connecté
  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/auth");
    }
  }, [user, authLoading, router]);

  // Détecter le support et l'état des notifications push
  useEffect(() => {
    const checkPush = async () => {
      if (!isPushSupported()) return;
      setNotifSupported(true);
      setNotifDenied(Notification.permission === "denied");
      try {
        const sub = await getPushSubscription();
        setNotifEnabled(!!sub);
      } catch {
        setNotifEnabled(false);
      }
    };
    checkPush();
  }, []);

  const handleTestNotification = async () => {
    setNotifTesting(true);
    try {
      const shown = await showTestNotification(t("notificationTestTitle"), t("notificationTestBody"));
      if (shown) showSuccess(t("notificationTestRequested"));
      else showError(t("notificationTestPermission"));
    } catch {
      showError(t("notificationTestError"));
    } finally {
      setNotifDenied(Notification.permission === "denied");
      setNotifTesting(false);
    }
  };

  const handleToggleNotifications = async () => {
    setNotifLoading(true);
    setNotifError(null);
    const errors = {
      configuration: "notificationPushConfiguration",
      permission: "notificationTestPermission",
      worker: "notificationPushWorker",
      browser: "notificationPushBrowser",
      unavailable: "notificationPushUnavailable",
      session: "notificationPushSession",
      save: "notificationPushSave",
    } as const;
    try {
      if (notifEnabled) {
        await unsubscribeFromPush();
        setNotifEnabled(false);
        showSuccess(t("notificationDisabled"));
      } else {
        await subscribeToPush();
        setNotifEnabled(true);
        setNotifDenied(false);
        showSuccess(t("notificationEnabled"));
      }
    } catch (err) {
      if (typeof Notification !== "undefined" && Notification.permission === "denied") {
        setNotifDenied(true);
      }
      setNotifError(t(err instanceof PushSubscriptionError ? errors[err.code] : "notificationUpdateError"));
    } finally {
      setNotifLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      if (!user) {
        setError("You must be logged in");
        setSaving(false);
        return;
      }

      const parsedSalary = parseFloat(salaryNet);
      if (isNaN(parsedSalary) || parsedSalary < 0) {
        setError("Please enter a valid amount");
        setSaving(false);
        return;
      }

      const parsedTaxRate = taxWithholdingRate.trim() 
        ? parseFloat(taxWithholdingRate) 
        : null;
      
      if (taxWithholdingRate.trim() && (isNaN(parsedTaxRate!) || parsedTaxRate! < 0 || parsedTaxRate! > 100)) {
        setError("Tax withholding rate must be between 0 and 100");
        setSaving(false);
        return;
      }

      await updateUserSettings(user.id, {
        salary_net: parsedSalary,
        tax_withholding_rate: parsedTaxRate,
        currency: selectedCurrency.code,
      });

      showSuccess("Settings saved successfully");
    } catch (err) {
      console.error("Error updating settings:", err);
      const errorMessage = err instanceof Error
        ? err.message
        : "Error saving. Please try again.";
      setError(errorMessage);
      showError(errorMessage);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newCategoryName.trim()) return;

    setError(null);

    try {
      const parentId = newCategoryParentId || null;
      const english = newCategoryName.trim();
      const french = newCategoryFrench.trim();
      const newCategory = await createCategory({
        user_id: user.id,
        name: french || english,
        color: newCategoryColor,
        name_en: english,
        ...(french ? { name_fr: french } : {}),
        ...(parentId ? { parent_id: parentId } : {}),
      });

      setCategories([...categories, {
        id: newCategory.id,
        name: newCategory.name,
        nameEn: newCategory.name_en ?? english,
        nameFr: newCategory.name_fr ?? (french || null),
        color: newCategory.color,
        parentId: newCategory.parent_id ?? parentId,
      }]);
      setExpandedCategoryIds((current) => {
        return parentId ? new Set(current).add(parentId) : current;
      });
      setNewCategoryName("");
      setNewCategoryFrench("");
      setNewCategoryParentId("");
      setNewCategoryColor("#6366F1");
      setCategorySearch("");
      setCategoryFormOpen(false);
      showSuccess(`Category "${newCategoryName.trim()}" created successfully`);
    } catch (err) {
      console.error("Error creating category:", err);
      const errorMessage = err instanceof Error && /name_en|name_fr|column|schema cache/i.test(err.message)
        ? "Run supabase/migrations/add_category_translations.sql in the Supabase SQL editor, then reload."
        : err instanceof Error
        ? err.message
        : "Error creating category";
      setError(errorMessage);
      showError(errorMessage);
    }
  };

  const handleEditCategory = (category: CategoryItem) => {
    setEditingCategoryId(category.id);
    setEditingEnglish(categoryDisplayName(category));
    setEditingFrench(categoryBankLabel(category));
  };

  const handleSaveCategoryEdit = async (categoryId: string) => {
    const english = editingEnglish.trim();
    const french = editingFrench.trim();
    if (!english) {
      setError("The English name cannot be empty");
      return;
    }

    setError(null);

    try {
      await updateCategory(categoryId, { name_en: english, name_fr: french || null });
      setCategories(categories.map(cat =>
        cat.id === categoryId ? { ...cat, nameEn: english, nameFr: french || null } : cat
      ));
      setEditingCategoryId(null);
      setEditingEnglish("");
      setEditingFrench("");
      showSuccess(`Category saved as "${english}"`);
    } catch (err) {
      console.error("Error updating category:", err);
      const errorMessage = err instanceof Error && /name_en|name_fr|column|schema cache/i.test(err.message)
        ? "Run supabase/migrations/add_category_translations.sql in the Supabase SQL editor, then reload."
        : err instanceof Error
        ? err.message
        : "Error updating category";
      setError(errorMessage);
      showError(errorMessage);
    }
  };

  const handleCancelCategoryEdit = () => {
    setEditingCategoryId(null);
    setEditingEnglish("");
    setEditingFrench("");
    setError(null);
  };

  const handleDeleteCategory = async (categoryId: string, categoryName: string) => {
    const childCount = categories.filter((category) => category.parentId === categoryId).length;
    const message = childCount > 0
      ? `Delete "${categoryName}" and its ${childCount} subcategories? Expenses will not be deleted.`
      : `Are you sure you want to delete the category "${categoryName}"? Associated expenses will not be deleted.`;
    if (!confirm(message)) {
      return;
    }

    setDeletingCategoryId(categoryId);
    setError(null);

    try {
      await deleteCategory(categoryId);
      setCategories(categories.filter(cat => cat.id !== categoryId && cat.parentId !== categoryId));
      if (editingCategoryId === categoryId) handleCancelCategoryEdit();
      showSuccess(`Category "${categoryName}" deleted successfully`);
    } catch (err) {
      console.error("Error deleting category:", err);
      const errorMessage = err instanceof Error
        ? err.message
        : "Error deleting category";
      setError(errorMessage);
      showError(errorMessage);
    } finally {
      setDeletingCategoryId(null);
    }
  };

  const handleResetCategories = async () => {
    if (!user || isGuestUser(user.id) || resettingCategories || !window.confirm(t("settingsCategoryResetConfirm"))) return;
    setResettingCategories(true);
    try {
      await resetCategoryCatalog(user.id);
      invalidateTransactionSync(user.id);
      invalidateBudgetCache();
      setCategories([]);
      setCategorySearch("");
      setExpandedCategoryIds(new Set());
      setCategoryFormOpen(false);
      setNewCategoryParentId("");
      handleCancelCategoryEdit();
      showSuccess(t("settingsCategoryResetDone"));
    } catch {
      showError(t("settingsCategoryResetError"));
    } finally {
      setResettingCategories(false);
    }
  };

  // Couleurs prédéfinies pour les catégories
  const predefinedColors = [
    "#FF2D8A", // Pink (Housing)
    "#8A2BFF", // Purple (Children)
    "#316CFF", // Blue (Subscriptions)
    "#FFC04A", // Yellow (Transport)
    "#A1A1A1", // Gray (Other)
    "#6366F1", // Indigo (Crédit)
    "#10B981", // Green
    "#F59E0B", // Amber
    "#EF4444", // Red
    "#06B6D4", // Cyan
  ];

  const forest = categoryForest(categories);
  const roots = forest.get(null) ?? [];

  const normalizeCategory = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const needle = normalizeCategory(categorySearch.trim());
  const matchingIds = new Set<string>();
  const collectMatches = (category: CategoryItem): boolean => {
    const children = forest.get(category.id) ?? [];
    const descendants = children.map(collectMatches);
    const names = [category.name, category.nameEn, category.nameFr, categoryDisplayName(category), categoryBankLabel(category)];
    if (!descendants.includes(true) && category.id !== editingCategoryId &&
      !names.some((name) => name && normalizeCategory(name).includes(needle))) return false;
    matchingIds.add(category.id);
    return true;
  };
  if (needle) roots.forEach(collectMatches);
  const visibleRoots = needle ? roots.filter((category) => matchingIds.has(category.id)) : roots;
  const newCategoryParent = roots.find((category) => category.id === newCategoryParentId);
  const localCategoryName = (category: CategoryItem) => locale === "fr"
    ? categoryBankLabel(category) || category.name
    : categoryDisplayName(category);
  const openCategoryForm = (parentId: string) => {
    setNewCategoryParentId(parentId);
    setCategoryFormOpen(true);
  };

  const renderCategoryBranch = (category: CategoryItem): React.ReactNode => {
    const children = (forest.get(category.id) ?? []).filter((child) => !needle || matchingIds.has(child.id));
    const expanded = Boolean(needle) || expandedCategoryIds.has(category.id);
    return (
      <div key={category.id}>
        {renderCategoryRow(category, children.length > 0, expanded, roots.includes(category))}
        {expanded && children.length > 0 && (
          <div className="ml-5 mt-1 space-y-1 border-l border-gray-200 pl-3 dark:border-white/10">
            {children.map((child) => renderCategoryBranch(child))}
          </div>
        )}
      </div>
    );
  };

  const renderCategoryRow = (category: CategoryItem, hasChildren: boolean, expanded: boolean, isRoot: boolean) => (
    <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-white p-3 dark:border-transparent dark:bg-white/2">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setExpandedCategoryIds((current) => {
              const next = new Set(current);
              if (next.has(category.id)) next.delete(category.id);
              else next.add(category.id);
              return next;
            })}
            disabled={Boolean(needle)}
            className="rounded p-0.5 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10"
            aria-expanded={expanded}
            aria-label={t(expanded ? "settingsCategoryCollapse" : "settingsCategoryExpand", { name: categoryDisplayName(category) })}
          >
            {expanded ? <ChevronDownIcon className="h-4 w-4" /> : <ChevronRightIcon className="h-4 w-4" />}
          </button>
        ) : (
          <span className="w-5" aria-hidden="true" />
        )}
        <div className="h-4 w-4 flex-shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
        {editingCategoryId === category.id ? (
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <input
              type="text"
              value={editingEnglish}
              onChange={(e) => setEditingEnglish(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSaveCategoryEdit(category.id);
                else if (e.key === "Escape") handleCancelCategoryEdit();
              }}
              aria-label="English name"
              placeholder="English"
              className="min-w-0 rounded border border-gray-300 bg-white px-2 py-1 text-sm font-medium text-gray-900 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
              autoFocus
            />
            <input
              type="text"
              value={editingFrench}
              onChange={(e) => setEditingFrench(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSaveCategoryEdit(category.id);
                else if (e.key === "Escape") handleCancelCategoryEdit();
              }}
              aria-label="French bank label"
              placeholder="French bank label"
              className="min-w-0 rounded border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
            />
          </span>
        ) : (
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">
              {localCategoryName(category)}
            </span>
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        {editingCategoryId === category.id ? (
          <>
            <button
              onClick={() => handleSaveCategoryEdit(category.id)}
              className="rounded-lg p-1.5 text-green-600 transition-colors hover:bg-green-50 dark:text-white dark:hover:bg-white/10"
              title="Save"
            >
              <CheckIcon className="h-4 w-4" />
            </button>
            <button
              onClick={handleCancelCategoryEdit}
              className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-50 dark:text-white dark:hover:bg-white/10"
              title="Cancel"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
            <button
              onClick={() => handleDeleteCategory(category.id, categoryDisplayName(category))}
              disabled={deletingCategoryId === category.id}
              className="rounded-lg p-1.5 text-red-500 transition-colors hover:bg-red-50 disabled:opacity-50 dark:text-white dark:hover:bg-white/10"
              title={t("settingsCategoryDelete")}
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </>
        ) : (
          <>
            {isRoot && (
              <button type="button" onClick={() => openCategoryForm(category.id)}
                aria-label={t("settingsCategoryAddUnder", { name: localCategoryName(category) })}
                title={t("settingsCategoryAddUnder", { name: localCategoryName(category) })}
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10">
                <PlusIcon aria-hidden="true" className="size-4" />
              </button>
            )}
            <button
              onClick={() => handleEditCategory(category)}
              disabled={deletingCategoryId === category.id || editingCategoryId !== null}
              className="rounded-lg p-1.5 text-blue-500 transition-colors hover:bg-blue-50 disabled:opacity-50 dark:text-white dark:hover:bg-white/10"
              title={t("settingsCategoryEdit")}
            >
              <PencilIcon className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );

  useEffect(() => {
    if (categoryFormOpen) categoryNameInput.current?.focus();
  }, [categoryFormOpen, newCategoryParentId]);

  useEffect(() => {
    if (authLoading || loading || !user) return;
    const openLinkedSection = () => {
      const id = window.location.hash.slice(1);
      if (id === "synthesis-widgets" || id === "charts-widgets") {
        setWidgetPage(id === "charts-widgets" ? "charts" : "synthesis");
      }
      const section = document.getElementById(id === "charts-widgets" ? "synthesis-widgets" : id);
      if (section instanceof HTMLDetailsElement) {
        section.open = true;
        section.scrollIntoView({ block: "nearest" });
      }
    };
    openLinkedSection();
    window.addEventListener("hashchange", openLinkedSection);
    return () => window.removeEventListener("hashchange", openLinkedSection);
  }, [authLoading, loading, user]);

  if (authLoading || loading) {
    return <LoadingScreen />;
  }

  if (!user) {
    return null; // Redirection en cours
  }

  return (
    <>
      <div id="page-top-anchor" className="absolute top-0 left-0 w-1 h-1 opacity-0 pointer-events-none" aria-hidden="true" />
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-flowBg px-5 dark:bg-transparent lg:ml-60 lg:mr-auto lg:w-[min(72rem,calc(100%-15rem))] lg:max-w-none">
      <Header />

      <main className="min-h-0 flex-1 space-y-3 overflow-y-auto pt-[var(--availo-header)] pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:pb-4">
        <h1 className="px-1 text-[22px] font-semibold tracking-tight text-gray-900 dark:text-white">{t("settingsPageTitle")}</h1>
          {error && (
            <div className="mb-4 rounded-lg bg-red-50 border border-red-200 dark:bg-red-900/30 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

        <SettingsSection title={t("settingsPreferences")}>
          <div className="space-y-5">
            {/* Theme Toggle */}
            <div>
              <label className="block text-sm font-medium text-gray-900 dark:text-gray-300 mb-3">
                {t("settingsAppearance")}
              </label>
              <div className="flex items-center justify-between p-4 rounded-lg bg-white dark:bg-white/2 border border-gray-200 dark:border-transparent">
                <div className="flex items-center gap-3">
                  <div className="text-sm">
                    <div className="font-medium text-gray-900 dark:text-gray-100">
                      {theme === "dark" ? t("settingsDark") : t("settingsLight")}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-flow-primary focus:ring-offset-2 ${
                    theme === "dark" ? "bg-flow-primary" : "bg-gray-300"
                  }`}
                  role="switch"
                  aria-checked={theme === "dark"}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      theme === "dark" ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>

            <div>
              <p className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{t("language")}</p>
              <div className="grid grid-cols-2 gap-2">
                {(["en", "fr"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setLocale(value)}
                    className={`rounded-lg px-3 py-2 text-sm font-medium ${locale === value ? "bg-flow-primary text-white" : "bg-gray-100 text-gray-800 dark:bg-white/10 dark:text-gray-100"}`}
                    aria-pressed={locale === value}
                  >
                    {value === "en" ? t("english") : t("french")}
                  </button>
                ))}
              </div>
            </div>

          </div>
        </SettingsSection>

        <button
          type="button"
          aria-haspopup="dialog"
          onClick={openWelcomeTour}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-left text-sm font-medium text-gray-900 hover:bg-gray-50 dark:border-white/10 dark:bg-white/5 dark:text-gray-100 dark:hover:bg-white/10"
        >
          {t("welcomeReplay")}
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-gray-500 dark:text-gray-400" />
        </button>

        {!isGuestUser(user.id) && (
          <SettingsSection title={t("devicePinTitle")}>
            <DevicePinSettings userId={user.id} />
          </SettingsSection>
        )}

        <SettingsSection title={t("settingsFinances")}>
          <Link
            href="/expenses"
            className="mb-4 flex min-h-12 items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-900 hover:bg-gray-50 dark:border-white/10 dark:bg-white/5 dark:text-gray-100 dark:hover:bg-white/10"
          >
            <CalendarDaysIcon aria-hidden="true" className="size-5 shrink-0 text-flow-primary" />
            <span className="flex-1">{t("scheduledExpenses")}</span>
            <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-gray-500 dark:text-gray-400" />
          </Link>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Salaire net */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {t("settingsSalary")}
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={salaryNet}
                  onChange={(e) => setSalaryNet(e.target.value)}
                  placeholder="0.00"
                  required
                  className="money flex-1 min-w-0 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
                />
                <select
                  value={selectedCurrency.code}
                  onChange={(e) => {
                    const currency = currencies.find((c) => c.code === e.target.value);
                    if (currency) setSelectedCurrency(currency);
                  }}
                  className="flex-shrink-0 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
                >
                  {currencies.map((currency) => (
                    <option key={currency.code} value={currency.code}>
                      {currency.symbol} {currency.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Prélèvement à la source */}
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {t("settingsTax")}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={taxWithholdingRate}
                onChange={(e) => setTaxWithholdingRate(e.target.value)}
                placeholder="e.g. 10.5"
                className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {t("settingsTaxHint")}
              </p>
              {salaryNet && taxWithholdingRate && (
                <div className="mt-2 p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
                  <p className="text-sm text-blue-800 dark:text-blue-200">
                    <strong>{t("settingsNetIncome")}</strong>{" "}
                    {discreetAmounts() ? HIDDEN_AMOUNT : (
                      <>
                        {(
                          parseFloat(salaryNet) * (1 - parseFloat(taxWithholdingRate) / 100)
                        ).toLocaleString(locale === "fr" ? "fr-FR" : "en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{" "}
                        {selectedCurrency.symbol}
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>

            <div>
              <p className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{t("settingsMonthStart")}</p>
              <div className="grid grid-cols-2 gap-2">
                {([
                  ["salary", t("settingsMonthSalary")],
                  ["calendar", t("settingsMonthCalendar")],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setMonthStart(value);
                      if (!user) return;
                      void saveMonthStart(user.id, value)
                        .then(() => showSuccess(value === "salary" ? "Months start on the salary date" : "Months start on the first day"))
                        .catch((error: unknown) => showError(error instanceof Error ? error.message : "Could not save the month start"));
                    }}
                    className={`rounded-lg px-3 py-2 text-sm font-medium ${monthStart === value ? "bg-flow-primary text-white" : "bg-gray-100 text-gray-800 dark:bg-white/10 dark:text-gray-100"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                {t("settingsMonthHint")}
              </p>
            </div>

            {user && paydayAccounts.length > 0 && (
              <fieldset className="space-y-3 rounded-xl border border-gray-200 p-3 dark:border-white/10">
                <legend className="px-1 text-sm font-medium">{t("accountPaydayTitle")}</legend>
                <label className="block text-sm">
                  {t("accountName")}
                  <select value={paydayAccount} onChange={(event) => editPayday(user.id, event.target.value)}
                    className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#17191F]">
                    {paydayAccounts.map((account) => <option key={account.id} value={account.id}>{account.name || t("accountName")}</option>)}
                  </select>
                </label>
                <label className="block text-sm">
                  {t("accountPaydayRule")}
                  <select value={paydayKind} onChange={(event) => {
                    const kind = event.target.value as typeof paydayKind;
                    setPaydayKind(kind);
                    setPaydayValue(kind === "day" ? "15" : kind === "before-end" ? "5" : "");
                  }} className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#17191F]">
                    <option value="default">{t("accountPaydayDefault")}</option>
                    <option value="calendar">{t("accountPaydayCalendar")}</option>
                    <option value="day">{t("accountPaydayDay")}</option>
                    <option value="before-end">{t("accountPaydayBeforeEnd")}</option>
                  </select>
                </label>
                {(paydayKind === "day" || paydayKind === "before-end") && (
                  <label className="block text-sm">
                    {t(paydayKind === "day" ? "accountPaydayDayNumber" : "accountPaydayOffset")}
                    <input type="number" step={1} min={paydayKind === "day" ? 1 : 0} max={paydayKind === "day" ? 31 : 27}
                      value={paydayValue} onChange={(event) => setPaydayValue(event.target.value)}
                      className="ml-2 w-20 rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-[#17191F]" />
                  </label>
                )}
                <p className="text-xs text-gray-500 dark:text-gray-400">{t("accountPaydayHelp")}</p>
                <button type="button" className="rounded-lg bg-flow-primary px-3 py-2 text-sm font-medium text-white" onClick={() => {
                  const rule = readPaydayRule({ kind: paydayKind, value: paydayValue === "" ? NaN : Number(paydayValue) });
                  if (!rule && paydayKind !== "default") {
                    showError(t("accountPaydayInvalid"));
                    return;
                  }
                  try {
                    saveAccountPaydayRule(user.id, paydayAccount, rule);
                    showSuccess(t("accountPaydaySaved"));
                  } catch {
                    showError(t("accountPaydaySaveError"));
                  }
                }}>{t("accountPaydaySave")}</button>
              </fieldset>
            )}

            {/* Bouton de sauvegarde */}
            <div className="pt-4">
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-flow-primary px-4 py-3 text-sm font-medium text-white hover:bg-flow-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t(saving ? "settingsSaving" : "settingsSave")}
              </button>
            </div>
          </form>
        </SettingsSection>

        <SettingsSection id="synthesis-widgets" title={t("widgetCatalog")}>
          <div role="group" aria-label={t("widgetPage")} className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
            {(["synthesis", "charts"] as const).map((page) => (
              <button
                key={page}
                type="button"
                aria-pressed={page === widgetPage}
                onClick={() => setWidgetPage(page)}
                className={`min-h-10 rounded-lg px-2 text-sm font-medium ${page === widgetPage ? "bg-white text-gray-900 shadow-sm dark:bg-white/15 dark:text-white" : "text-gray-600 dark:text-gray-300"}`}
              >
                {t(page === "synthesis" ? "analytics" : "charts")}
              </button>
            ))}
          </div>
          <p className="mb-4 text-sm text-gray-700 dark:text-gray-400">{t("widgetCatalogHint")}</p>
          <TileOrder
            key={widgetPage}
            layout={widgetPage === "synthesis" ? widgetLayout : widgetLayout.charts}
            onChange={(next) => {
              const { order, hidden, wide } = next;
              const board = { order, hidden, wide };
              const saved = widgetPage === "synthesis" ? { ...widgetLayout, ...board } : { ...widgetLayout, charts: board };
              setWidgetLayout(saved);
              widgetSaveQueue.current = widgetSaveQueue.current
                .then(() => saveHomeWidgets(user.id, saved))
                .catch(() => showError(t("widgetVisibilitySaveError")));
            }}
          />
        </SettingsSection>

        {/* Section Notifications */}
        <SettingsSection title={t("settingsNotifications")}>
          <p className="text-sm text-gray-700 dark:text-gray-400 mb-6">
            {t("notificationRemindersDescription")}
          </p>

          {!notifSupported ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t("notificationUnsupported")}
            </p>
          ) : (
            <div className="flex items-center justify-between p-4 rounded-lg bg-white dark:bg-white/2 border border-gray-200 dark:border-transparent">
              <div className="text-sm pr-4">
                <div className="font-medium text-gray-900 dark:text-gray-100">
                  {t("notificationReminders")}
                </div>
                <div className="text-xs text-gray-700 dark:text-gray-400 mt-0.5">
                  {notifDenied
                    ? t("notificationBlocked")
                    : notifEnabled
                    ? t("notificationEnabled")
                    : t("notificationDisabled")}
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleNotifications}
                disabled={notifLoading || notifTesting || notifDenied}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-flow-primary focus:ring-offset-2 disabled:opacity-50 ${
                  notifEnabled ? "bg-flow-primary" : "bg-gray-300"
                }`}
                role="switch"
                aria-checked={notifEnabled}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    notifEnabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          )}
          {notifSupported && (
            <button type="button" onClick={handleTestNotification} disabled={notifDenied || notifLoading || notifTesting}
              className="mt-3 min-h-10 rounded-xl border border-gray-200 px-3 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50 dark:border-white/10 dark:text-white dark:hover:bg-white/10">
              {t(notifTesting ? "notificationTesting" : "notificationTest")}
            </button>
          )}
          {notifError && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{notifError}</p>}
        </SettingsSection>

        {/* Section Catégories */}
        <SettingsSection title={t("settingsCategories")}>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-40 flex-1">
              <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-gray-500" />
              <input type="search" value={categorySearch} onChange={(event) => setCategorySearch(event.target.value)}
                placeholder={t("searchCategories")} aria-label={t("searchCategories")}
                className="min-h-10 w-full rounded-xl border border-gray-200 bg-white py-2 ps-9 pe-3 text-sm text-gray-900 dark:border-white/10 dark:bg-[#17191F] dark:text-white" />
            </label>
            <button type="button" aria-expanded={categoryFormOpen && !newCategoryParentId} aria-controls="new-category-form"
              onClick={() => openCategoryForm("")}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-flow-primary px-3 text-sm font-medium text-white">
              <PlusIcon aria-hidden="true" className="size-4" />
              {t("settingsCategoryAdd")}
            </button>
          </div>

          <div id="new-category-form" hidden={!categoryFormOpen}>
            <form onSubmit={handleCreateCategory} className="mt-4 space-y-4 rounded-xl border border-gray-200 p-3 dark:border-white/10">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-gray-900 dark:text-white">
                  {newCategoryParent
                    ? t("settingsCategoryAddUnder", { name: localCategoryName(newCategoryParent) })
                    : t("settingsCategoryAdd")}
                </p>
                <button type="button" onClick={() => setCategoryFormOpen(false)}
                  aria-label={t("settingsCategoryCloseForm")}
                  className="shrink-0 rounded-lg p-1 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10">
                  <XMarkIcon aria-hidden="true" className="size-4" />
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t("settingsCategoryName")}
                </label>
                <input
                  type="text"
                  ref={categoryNameInput}
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t("settingsCategoryBankLabel")}
                </label>
                <input
                  type="text"
                  value={newCategoryFrench}
                  onChange={(e) => setNewCategoryFrench(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 px-4 py-2 focus:border-flow-primary focus:outline-none focus:ring-2 focus:ring-flow-primary/20"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t("settingsCategoryColor")}
                </label>
                <div className="flex items-center gap-3">
                  <ColorPicker
                    value={newCategoryColor}
                    onChange={(color) => setNewCategoryColor(color)}
                  />
                  <div className="flex flex-wrap gap-2 flex-1">
                    {predefinedColors.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setNewCategoryColor(color)}
                        className={`h-8 w-8 rounded-full border-2 transition-all ${
                          newCategoryColor === color
                            ? "border-gray-900 scale-110"
                            : "border-gray-300 hover:border-gray-400"
                        }`}
                        style={{ backgroundColor: color }}
                        title={color}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={!newCategoryName.trim()}
                className="w-full rounded-lg bg-flow-primary px-4 py-2 text-sm font-medium text-white hover:bg-flow-primary/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <PlusIcon className="h-4 w-4" />
                {t(newCategoryParentId ? "settingsCategoryAddChild" : "settingsCategoryAdd")}
              </button>
            </form>
          </div>

          <div className="mt-4 space-y-2">
            {visibleRoots.map((category) => renderCategoryBranch(category))}
            {visibleRoots.length === 0 && <p className="text-sm text-gray-500">{t("settingsCategoryEmpty")}</p>}
          </div>
          {!isGuestUser(user.id) && categories.length > 0 && (
            <button type="button" onClick={handleResetCategories} disabled={resettingCategories || deletingCategoryId !== null}
              className="mt-4 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-400/30 dark:text-red-300 dark:hover:bg-red-500/10">
              {t(resettingCategories ? "deletingAccount" : "settingsCategoryReset")}
            </button>
          )}
        </SettingsSection>

      </main>

      <BottomNav />
    </div>
    </>
  );
}

