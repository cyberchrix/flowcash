export type AccountBalanceInput = {
  openingCents: number;
  incomeCents: number;
  spentCents: number;
  upcomingCents: number;
};

export type AccountBalance = {
  openingCents: number;
  incomeCents: number;
  spentCents: number;
  currentCents: number;
  upcomingCents: number;
  forecastCents: number;
};

/**
 * Current balance applies the posted signed flows once:
 * opening (before the salary, when that is how the opening was stored)
 * plus income already received, including a negative income kept as a deduction,
 * minus posted spending.
 * The forecast then subtracts charges that are still unpaid. It does not add an
 * expected income, because the books do not separate money still to come from
 * money already received.
 */
export function expectedChangeCents(currentCents: number, forecastCents: number) {
  return forecastCents - currentCents;
}

export function accountBalance(input: AccountBalanceInput): AccountBalance {
  const currentCents = input.openingCents + input.incomeCents - input.spentCents;
  return {
    openingCents: input.openingCents,
    incomeCents: input.incomeCents,
    spentCents: input.spentCents,
    currentCents,
    upcomingCents: input.upcomingCents,
    forecastCents: currentCents - input.upcomingCents,
  };
}
