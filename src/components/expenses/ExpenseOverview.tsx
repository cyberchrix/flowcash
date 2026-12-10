"use client";

import { useEffect, useState } from "react";
import { SummaryCard } from "@/components/SummaryCard";
import { ChargesByCategoryCard } from "@/components/ChargesByCategoryCard";
import { ExpensesHistogram } from "@/components/ExpensesHistogram";
import { PageLoadingScreen } from "@/components/LoadingScreen";
import { SalaryOnboardingModal } from "@/components/SalaryOnboardingModal";
import { ExpenseSimulator } from "@/components/ExpenseSimulator";
import { useAuth } from "@/hooks/useAuth";
import { getCategories } from "@/lib/supabase/categories";
import { getFixedExpenses, getExpensesByCategory } from "@/lib/supabase/expenses";
import { getUserSettings, updateUserSettings } from "@/lib/supabase/settings";
import { upsertCurrentMonthSnapshot } from "@/lib/supabase/snapshots";
import { Category } from "@/types";
import { Database } from "@/types/database";
import { useToast } from "@/contexts/ToastContext";
import { maskAmount } from "@/lib/discreet";

type Expense = Database["public"]["Tables"]["expenses"]["Row"];

export function ExpenseOverview() {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [expensesList, setExpensesList] = useState<Expense[]>([]);
  const [salaryNet, setSalaryNet] = useState(0);
  const [taxWithholdingRate, setTaxWithholdingRate] = useState<number | null>(null);
  const [netIncome, setNetIncome] = useState(0);
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [currency, setCurrency] = useState("EUR");
  const [loading, setLoading] = useState(true);
  const [showSalaryOnboarding, setShowSalaryOnboarding] = useState(false);
  const [showExpenseSimulator, setShowExpenseSimulator] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const loadData = async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      const categoriesData = await getCategories(user.id);
      setCategories(
        categoriesData.map((cat) => ({
          id: cat.id,
          name: cat.name,
          nameEn: cat.name_en ?? null,
          color: cat.color,
          percent: 0,
        }))
      );

      const rawExpenses = await getFixedExpenses(user.id);
      setExpensesList(rawExpenses as Expense[]);

      const expensesByCategory = await getExpensesByCategory(user.id);
      const totalExp = expensesByCategory.reduce((sum, cat) => sum + cat.total, 0);
      setTotalExpenses(totalExp);

      setCategories((prev) =>
        prev.map((cat) => {
          const expenseCat = expensesByCategory.find((e) => e.name === cat.name);
          return {
            ...cat,
            percent: expenseCat ? expenseCat.percent : 0,
          };
        })
      );

      const settings = await getUserSettings(user.id);
      if (settings) {
        const salary = Number(settings.salary_net) || 0;
        const taxRate = settings.tax_withholding_rate ? Number(settings.tax_withholding_rate) : null;

        setSalaryNet(salary);
        setTaxWithholdingRate(taxRate);

        const calculatedNetIncome = taxRate ? salary * (1 - taxRate / 100) : salary;
        setNetIncome(calculatedNetIncome);

        upsertCurrentMonthSnapshot(user.id, {
          netIncome: calculatedNetIncome,
          totalExpenses: totalExp,
          available: calculatedNetIncome - totalExp,
        });

        setCurrency(settings.currency || "EUR");

        if (!settingsLoaded && salary === 0) {
          setShowSalaryOnboarding(true);
        }
        setSettingsLoaded(true);
      }
    } catch (error) {
      console.error("Error loading data:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user]);

  const handleSalaryOnboardingComplete = (newSalaryNet: number) => {
    setSalaryNet(newSalaryNet);
    const calculatedNetIncome = taxWithholdingRate ? newSalaryNet * (1 - taxWithholdingRate / 100) : newSalaryNet;
    setNetIncome(calculatedNetIncome);
    setShowSalaryOnboarding(false);
    loadData();
  };

  useEffect(() => {
    const calculatedNetIncome = taxWithholdingRate ? salaryNet * (1 - taxWithholdingRate / 100) : salaryNet;
    setNetIncome(calculatedNetIncome);
  }, [salaryNet, taxWithholdingRate]);

  const handleSalaryUpdate = async (newSalary: number) => {
    if (!user) return;
    try {
      await updateUserSettings(user.id, { salary_net: newSalary });
      setSalaryNet(newSalary);

      const calculatedNetIncome = taxWithholdingRate ? newSalary * (1 - taxWithholdingRate / 100) : newSalary;
      setNetIncome(calculatedNetIncome);

      showSuccess(`Net income updated to ${maskAmount(`${calculatedNetIncome.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`)}`);
    } catch (err) {
      console.error("Error updating salary:", err);
      showError(err instanceof Error ? err.message : "Error updating net income");
    }
  };

  if (loading) {
    return <PageLoadingScreen />;
  }

  const remaining = netIncome - totalExpenses;

  return (
    <>
      <div className="space-y-2">
        <SummaryCard
          salaryNet={netIncome}
          totalExpenses={totalExpenses}
          remaining={remaining}
          onSalaryUpdate={handleSalaryUpdate}
          onOpenSimulator={() => setShowExpenseSimulator(true)}
        />
        <ChargesByCategoryCard categories={categories} totalExpenses={totalExpenses} currency={currency} />
        <ExpensesHistogram expenses={expensesList} currency={currency} />
      </div>

      <SalaryOnboardingModal isOpen={showSalaryOnboarding} onComplete={handleSalaryOnboardingComplete} />

      <ExpenseSimulator
        isOpen={showExpenseSimulator}
        onClose={() => setShowExpenseSimulator(false)}
        categories={categories}
        netIncome={netIncome}
        currentTotalExpenses={totalExpenses}
        currency={currency}
      />
    </>
  );
}
