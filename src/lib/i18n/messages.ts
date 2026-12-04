export type Locale = "en" | "fr";

export const messages = {
  en: {
    analytics: "Analytics",
    transactions: "Transactions",
    more: "More",
    expenses: "Expenses",
    parameters: "Parameters",
    overview: "Overview",
    detail: "Detail",
    previousPeriod: "Previous month",
    nextPeriod: "Next month",
    chooseMonth: "Choose month",
    forecastLeft: "Forecast left",
    income: "Income",
    plannedExpenses: "Planned expenses",
    planned: "Planned",
    actual: "Actual",
    difference: "Difference",
    fixedExpenses: "Fixed expenses",
    variableExpenses: "Variable expenses",
    spent: "Spending",
    paydayBalance: "Balance at payday",
    editBalance: "Edit the balance at payday",
    monthSpending: "Spending this month",
    ofPlanned: "of {amount} planned",
    ofBudget: "{percent}% of the budget",
    topCategories: "Top categories",
    viewAllCategories: "View all categories",
    viewTransactions: "View {count} transactions",
    viewTransaction: "View 1 transaction",
    noTransactions: "No transactions this month",
    upcoming: "Upcoming payments",
    viewAllPayments: "View all payments",
    showFewer: "Show fewer",
    noPayments: "No payments left",
    sixMonths: "Spending over 6 months",
    recorded: "{month} · {amount} recorded",
    unfinished: "This month is still unfinished.",
    topMerchants: "Top merchants",
    transactionCount: "{count} transactions",
    oneTransaction: "1 transaction",
    noMerchants: "No merchants in this period.",
    moreFigures: "More figures",
    cashFlow: "Cash flow",
    dailyAverage: "Daily average",
    perTransaction: "Per transaction",
    compared: "Compared with the previous period",
    noComparison: "No equivalent spending in the previous period.",
    up: "Up {amount} ({percent}%).",
    down: "Down {amount} ({percent}%).",
    balanceTitle: "Balance at payday",
    balanceHintSalary: "The account balance when this salary arrived. Leave empty to use the calculated balance.",
    balanceHintCalendar: "The account balance on the first day of the month. Leave empty to use the calculated balance.",
    toggleSign: "Toggle sign",
    save: "Save",
    cancel: "Cancel",
    amountError: "Enter an amount like -200.50",
    language: "Language",
    english: "English",
    french: "Français",
    left: "left",
    over: "over",
    unusual: "Unusual",
    monthlyAverage: "Monthly average {amount}. An unusual month stays in the average.",
    close: "Close",
    category: "Category",
    importAction: "Import",
    importHint: "Import the statement of operations from your bank.",
    filters: "Filters",
    allDates: "All dates",
    netFlow: "Net flow",
    searchTransactions: "Search transactions",
    searchExpenses: "Search an expense",
    noSearchResults: "No transactions match this search.",
    showAll: "Back to the list",
    resetFilters: "Reset",
    allCategories: "All categories",
    uncategorized: "Uncategorized",
    keywordsAction: "Categorization keywords",
    clear: "Clear",
    clearAll: "This deletes every imported transaction. Budgets and keywords stay.",
    clearDespiteFilters: "A filter is active. This still deletes every imported transaction, including the ones hidden by the current search or filters. Budgets and keywords stay.",
    deleteAll: "Delete all",
    clearing: "Clearing…",
    moreActions: "More actions",
    noFilterResults: "No transactions for this filter.",
    everyCategorized: "Every transaction has a category.",
    activeFilters: "{count} filters active",
    removeFilter: "Remove {name}",
  },
  fr: {
    analytics: "Synthèse",
    transactions: "Transactions",
    more: "Plus",
    expenses: "Dépenses",
    parameters: "Paramètres",
    overview: "Aperçu",
    detail: "Détail",
    previousPeriod: "Mois précédent",
    nextPeriod: "Mois suivant",
    chooseMonth: "Choisir le mois",
    forecastLeft: "Reste à vivre prévu",
    income: "Revenus",
    plannedExpenses: "Dépenses prévues",
    planned: "Prévu",
    actual: "Réel",
    difference: "Écart",
    fixedExpenses: "Dépenses fixes",
    variableExpenses: "Dépenses variables",
    spent: "Dépenses",
    paydayBalance: "Solde au jour de paie",
    editBalance: "Modifier le solde au jour de paie",
    monthSpending: "Dépenses du mois",
    ofPlanned: "sur {amount} prévus",
    ofBudget: "{percent} % du budget",
    topCategories: "Principales dépenses",
    viewAllCategories: "Toutes les catégories",
    viewTransactions: "Voir les {count} opérations",
    viewTransaction: "Voir l'opération",
    noTransactions: "Aucune opération ce mois-ci",
    upcoming: "Échéances à venir",
    viewAllPayments: "Toutes les échéances",
    showFewer: "Réduire",
    noPayments: "Aucune échéance",
    sixMonths: "Dépenses sur 6 mois",
    recorded: "{month} · {amount} enregistrés",
    unfinished: "Ce mois n'est pas terminé.",
    topMerchants: "Principaux commerçants",
    transactionCount: "{count} opérations",
    oneTransaction: "1 opération",
    noMerchants: "Aucun commerçant sur cette période.",
    moreFigures: "Autres chiffres",
    cashFlow: "Flux de trésorerie",
    dailyAverage: "Moyenne quotidienne",
    perTransaction: "Par opération",
    compared: "Comparé à la période précédente",
    noComparison: "Pas de dépense comparable sur la période précédente.",
    up: "En hausse de {amount} ({percent} %).",
    down: "En baisse de {amount} ({percent} %).",
    balanceTitle: "Solde au jour de paie",
    balanceHintSalary: "Le solde du compte à l'arrivée de ce salaire. Laisse le champ vide pour revenir au calcul automatique.",
    balanceHintCalendar: "Le solde du compte le premier jour du mois. Laisse le champ vide pour revenir au calcul automatique.",
    toggleSign: "Changer le signe",
    save: "Enregistrer",
    cancel: "Annuler",
    amountError: "Saisis un montant comme -200,50",
    language: "Langue",
    english: "English",
    french: "Français",
    left: "restant",
    over: "dépassé",
    unusual: "Inhabituel",
    monthlyAverage: "Moyenne mensuelle {amount}. Un mois inhabituel reste dans la moyenne.",
    close: "Fermer",
    category: "Catégorie",
    importAction: "Importer",
    importHint: "Importez le relevé d'opérations de votre banque.",
    filters: "Filtres",
    allDates: "Toutes les dates",
    netFlow: "Flux net",
    searchTransactions: "Rechercher",
    searchExpenses: "Rechercher une dépense",
    noSearchResults: "Aucune opération ne correspond à cette recherche.",
    showAll: "Revenir à la liste",
    resetFilters: "Réinitialiser",
    allCategories: "Toutes les catégories",
    uncategorized: "Sans catégorie",
    keywordsAction: "Mots-clés de catégorie",
    clear: "Effacer",
    clearAll: "Cela efface toutes les opérations importées. Les budgets et les mots-clés sont conservés.",
    clearDespiteFilters: "Un filtre est actif. Cela efface quand même toutes les opérations importées, y compris celles masquées par la recherche ou les filtres. Les budgets et les mots-clés sont conservés.",
    deleteAll: "Tout effacer",
    clearing: "Effacement…",
    moreActions: "Autres actions",
    noFilterResults: "Aucune opération pour ce filtre.",
    everyCategorized: "Toutes les opérations ont une catégorie.",
    activeFilters: "{count} filtres actifs",
    removeFilter: "Retirer {name}",
  },
} as const;

export type MessageKey = keyof (typeof messages)["en"];

export function translate(locale: Locale, key: MessageKey, values?: Record<string, string | number>) {
  let text: string = messages[locale][key];
  if (!values) return text;
  for (const [name, value] of Object.entries(values)) {
    text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

export function formatMoney(cents: number, locale: Locale) {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}

export function formatMonthLabel(month: string, locale: Locale) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

export function formatShortMonth(month: string, locale: Locale) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

export function formatTransactionDate(date: string, locale: Locale) {
  const [year, monthNumber, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, day)));
}

export function formatDayMonth(date: string, locale: Locale) {
  const [year, monthNumber, day] = date.split("-").map(Number);
  const month = new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, day)));
  if (locale === "fr") return `${day} ${month}`;
  return `${day} ${month.replace(".", "")}`;
}
