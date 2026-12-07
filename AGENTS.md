# Availo

Consignes permanentes pour tout le dépôt. Availo permet de suivre le solde disponible, les opérations et les budgets, puis d’anticiper les charges et les creux de trésorerie.

## État observé dans le dépôt

- **Stack et conventions.** Next.js 16 App Router, React 19 avec React Compiler, TypeScript strict, npm et `package-lock.json`. Tailwind CSS 4 via PostCSS, Heroicons, Framer Motion. Alias `@/*` vers `src/*`. ESLint 9 avec les configurations Next.js Core Web Vitals et TypeScript. Les tests `*.test.ts` sont colocalisés avec le code et exécutés par Vitest en environnement Node.
- **Architecture.** `src/app/` regroupe pages, layouts et handlers HTTP. `src/components/` contient la navigation, les modales et les composants partagés, avec des sous-dossiers par domaine. `src/components/Providers.tsx` compose les contextes de langue, thème, navigation, modales et notifications. Les pages orchestrent encore une partie des lectures et des calculs. Les fonctions métier sont principalement dans `src/lib/finance/`, les imports et la catégorisation dans `src/lib/transactions/`, et les adaptateurs de données dans `src/lib/supabase/`.
- **Widgets.** `src/app/page.tsx` compose l’accueil avec les cartes de `src/components/finance/` et d’autres composants partagés. `src/lib/finance/homeWidgets.ts` gère les identifiants, l’ordre, la visibilité, les largeurs et les dispositions distinctes de l’accueil et des graphiques. Cette disposition versionnée relit les anciens formats. `src/lib/supabase/settings.ts` prend en charge la persistance du réglage `home_widgets` avec un stockage local.
- **Interface.** `src/app/globals.css`, `BackgroundGradient` et les composants existants portent l’identité visuelle. Thème sombre par défaut, thème clair, fonds et dégradés, accents rose/violet/bleu, police système et aménagements pour mobile et iOS. `Odometer` anime les chiffres et prend en compte la préférence de mouvement réduit et le masquage des montants. L’accueil gère le swipe tactile et au trackpad avec arbitrage du défilement vertical et verrouillage des gestes répétés. `LocaleContext` et `src/lib/i18n/messages.ts` alimentent l’interface FR/EN. Les catégories disposent aussi de règles de libellés bilingues.
- **Persistance et intégrations.** Supabase Auth et Postgres stockent les données par utilisateur avec des politiques RLS. Consulter `supabase/schema.sql`, `supabase/migrations/`, `migrations/` et `src/types/database.ts` ensemble. Les données couvrent catégories, charges, réglages, soldes d’ouverture, instantanés, imports, opérations, règles de catégorisation, budgets et rapprochements. Le mode invité utilise des données de démonstration et un état versionné dans le navigateur. Les opérations arrivent par CSV/XLSX ou Bridge, avec normalisation et déduplication par empreinte et occurrence. Plusieurs handlers serveur utilisent OpenAI. Le manifeste et le service worker assurent les fonctions PWA, et le cron Vercel déclenche les notifications Web Push.
- **Couverture existante.** Vitest couvre les calculs financiers et les périodes, les prévisions et l’assistant, les dispositions de widgets, les données invité, le mapping Bridge, les parseurs, la catégorisation et les doublons. Le dépôt ne contient pas de suite navigateur ou de snapshots visuels configurés.

### Invariants financiers observés

- Les opérations et les calculs récents utilisent des centimes entiers. Certaines charges planifiées et données historiques sont exprimées en unités monétaires. Convertir explicitement à la frontière et respecter la devise des agrégats. Dans `spending.ts`, les virements sont exclus des flux de revenu et de dépense, les remboursements réduisent la dépense nette, et les revenus conservent leur signe.
- `salaryPeriod.ts` distingue le mois civil du mois financé. Un salaire détecté à partir du 25 peut financer le mois suivant. La période financée s’étend d’une paie détectée jusqu’à la veille de la suivante. L’estimation de la paie en fin de mois est une règle distincte. Préserver la distinction entre la fenêtre de lecture et l’affectation des opérations à une période.
- `openingBalance.ts` donne priorité à un solde d’ouverture saisi, y compris zéro. Le report s’appuie sur les flux disponibles et suit une borne historique codée pour octobre 2026. Vérifier la portée par compte dans `accounts.ts` avant de réutiliser un solde d’ouverture.
- `accountBalance.ts` calcule le solde courant par ouverture + revenus comptabilisés − dépenses nettes. La prévision de base retranche les charges à venir encore impayées. `periodOutlook.ts` retranche aussi le reste variable estimé pour la période en cours. Garder distincts les flux comptabilisés, les charges planifiées, les rapprochements et les simulations. `budget.ts` et `reconcile.ts` portent notamment le prorata, les échéances et les allocations.

## Règles à respecter pour toute modification

- Appliquer Clean Architecture, SOLID et DRY de façon proportionnée. Réutiliser les composants, helpers et adaptateurs en place. Conserver les calculs dans des fonctions testables et les accès réseau ou stockage aux frontières existantes. Introduire une abstraction quand elle résout un besoin concret.
- Préserver l’identité d’Availo, les thèmes, les interactions et le comportement responsive. Ne supprimer aucune fonctionnalité ni aucun widget sans autorisation explicite. Maintenir les identifiants et la lecture des dispositions déjà enregistrées, les animations odometer et le swipe entre les mois. Préserver le défilement vertical, les autres commandes de navigation, la préférence de mouvement réduit et le mode discret.
- Maintenir la compatibilité FR/EN pour les textes, formats de montants et de dates, catégories et messages d’erreur. Réutiliser le contexte de langue et les conventions de formatage existantes.
- Protéger les résultats financiers et la compatibilité des données existantes. Réutiliser les fonctions de référence et vérifier les limites pertinentes, notamment changement de mois ou d’année, signe, devise, compte, remboursement, solde nul ou négatif et double comptage. Pour les imports et écritures, préserver la cohérence en cas de réessai ou d’échec partiel.
- Protéger les données personnelles et bancaires. Maintenir les contrôles d’identité et l’isolation RLS. Garder les clés privilégiées, jetons et secrets côté serveur, hors des logs, fixtures et fichiers suivis. Utiliser des exemples fictifs ou anonymisés et limiter les données transmises aux intégrations externes au nécessaire.
- Lors de l’ajout d’une lecture authentifiée, vérifier le comportement de `public/sw.js`, qui intercepte les requêtes GET de même origine. Exclure les réponses contenant des données personnelles du cache hors ligne.
- Après chaque modification, exécuter les vérifications pertinentes, notamment `npm test`, `npm run lint`, `npx --no-install tsc --noEmit --incremental false` et `npm run build` selon le périmètre. Ajouter un test ciblé si une régression métier échappe à la couverture existante. Pour les changements visuels ou d’interaction, vérifier les écrans touchés sur mobile et ordinateur, en clair et sombre et en FR/EN. Contrôler le swipe et l’odometer quand ils sont concernés. Signaler les échecs préexistants et les vérifications impossibles.
- Ne jamais effectuer de commit, de push ou de déploiement sans autorisation explicite de l’utilisateur. Préserver ses modifications locales.

## Recommandations d’amélioration

- Ajouter une couverture navigateur ciblée pour le swipe, l’odometer, les préférences de widgets et les thèmes, avec des données fictives stables pour les comparaisons visuelles.
- Lorsque des évolutions métier touchent plusieurs écrans, extraire progressivement les calculs dupliqués vers `src/lib/finance/` sous protection de tests de caractérisation. Documenter et valider les règles historiques de paie et de report avant de les généraliser.
- Renforcer les tests d’intégration autour des migrations, de l’isolation RLS et de la réimportation, ainsi que la vérification des libellés FR/EN des parcours critiques.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
