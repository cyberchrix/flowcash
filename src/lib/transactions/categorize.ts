import { normalizeMerchant } from "./normalize";
import { isPaymentToken } from "./suggestCategory";
import {
  Categorization,
  TransactionKind,
  UserCategorizationRule,
} from "./types";

function containsTerm(text: string, term: string): boolean {
  return ` ${text} `.includes(` ${term} `);
}

// Existing rules are single phrases. New rules put each required term on its own line.
export function keywordRuleTerms(pattern: string) {
  return pattern.split("\n").map(normalizeMerchant);
}

export function keywordRulePattern(words: readonly string[]) {
  const terms = [...new Set(words.flatMap((word) => normalizeMerchant(word).split(" ")))].sort();
  if (!terms.length || terms.some((term) => term.length < 3 || isPaymentToken(term))) return null;
  return terms.join("\n");
}

export function kindFromAmount(amountCents: number): TransactionKind {
  return amountCents > 0 ? "income" : "expense";
}

export function matchingUserRule(
  normalizedMerchant: string,
  amountCents: number,
  rules: UserCategorizationRule[]
): UserCategorizationRule | null {
  const text = normalizeMerchant(normalizedMerchant);
  return [...rules]
    .sort((left, right) =>
      right.priority - left.priority
      || Number(right.amountCents != null) - Number(left.amountCents != null)
      || normalizeMerchant(right.pattern).length - normalizeMerchant(left.pattern).length
    )
    .find((rule) => {
      const terms = keywordRuleTerms(rule.pattern);
      if (!terms.every((term) => !isPaymentToken(term) && containsTerm(text, term))) return false;
      if (rule.amountCents != null && Number(rule.amountCents) !== amountCents) return false;
      return true;
    }) ?? null;
}

export function categorizeTransaction(
  label: string,
  amountCents: number,
  rules: UserCategorizationRule[] = [],
  extra = ""
): Categorization {
  const normalizedMerchant = normalizeMerchant(label);
  const matchText = extra ? normalizeMerchant(`${label} ${extra}`) : normalizedMerchant;
  const userRule = matchingUserRule(matchText, amountCents, rules);

  if (userRule) {
    return {
      normalizedMerchant,
      kind: userRule.kind ?? kindFromAmount(amountCents),
      categoryName: userRule.categoryName,
      needsReview: userRule.needsReview,
    };
  }

  return {
    normalizedMerchant,
    kind: kindFromAmount(amountCents),
    categoryName: null,
    needsReview: true,
  };
}
